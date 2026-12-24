"""End-to-end checks of skb_qa_summary.html: the same files again, and files from elsewhere.

On folders written for each run, in a temporary place. Checked:

- Read again without a dialog, by the browser's handle to a dropped folder and
  by its entry: nothing changed, workbooks changed, new and gone, the folder
  itself gone; and by the older dialog, where the folder is chosen again;
- names Chrome leaves out of a folder it gives a handle to, such as one with a
  slash in the Finder: read all the same;
- names with å, ä and ö as a Mac's programs write them, a letter and a mark,
  and as a keyboard does, one letter: the same names;
- the button says that files have changed when the reader comes back to the
  page, and what the reading changed is shown, in the list and in the panel;
- the folders of earlier visits: listed, opened, forgotten, four at most, one
  that is gone and one the browser may not read;
- a link to a view, opened before the files are there, in a page that has
  them, and by somebody whose folder begins lower down; links that are broken;
- snapshots: saved, added alone and before the workbooks, twice, those of the
  page's first two versions, and files that only look like one;
- names and texts with markup in them, or beginning with "=", in a workbook,
  its sheets, files and folders and in a snapshot: shown as they are in every
  view, list and panel, and text in every export;
- the example makes way for the reader's own files;
- the page opened from disk, where no module and no worker can be loaded.

The page is driven in headless Chrome over CDP (qcpage.py). Run from the
repository root, with a server and a Chrome of your own:

    python3 resources/tests/serve.py 8765 &
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio \\
        --remote-debugging-port=9222 --user-data-dir=/tmp/qc-chrome about:blank &
    python3 skb_qa_summary/tests/test-ui-again.py

Needs openpyxl and websockets. Exit status is 0 when every check passes.
"""
import sys
sys.dont_write_bytecode = True

import base64
import csv
import io
import json
import os
import pathlib
import shutil
import unicodedata
from urllib.parse import quote

from openpyxl import load_workbook

from qcpage import EXPORT_HEAD, STATUS, URL, book, junk, run

HEAD = ['ID', 'Value', 'Unit', 'QC reviewer', 'QC comment', 'QC status', 'Reference']
SAYS = "$('status-text').textContent"
ROWS = "rows.map(r => [r.path, r.id, r.value, r.label])"
LINES = "[...document.querySelectorAll('#compare-body tr')].map(tr => [...tr.children].map(td => td.textContent.replace(/\\s+/g, ' ').trim()))"
KEPT = "[...document.querySelectorAll('#kept .link-btn')].map(b => b.textContent)"
IDS = "[...document.querySelectorAll('#params-body .id-btn')].map(b => b.textContent)"


def study(base, later=False):
    """Three workbooks in Study/excel; later one has changed, one has gone and one is new."""
    excel = os.path.join(base, 'Study', 'excel')
    book(os.path.join(excel, 'a.xlsx'), {'Params': [HEAD, ['flow', 1.5 if later else 1, 'm3/yr', 'Alm', '', 'OK-PSAR', 'Report 1'],
                                                    ['height', 2, 'm', 'Alm', '', 'OK-PSAR' if later else 'Preliminary', 'Report 1'], ['depth', 3, 'm', 'Berg', 'late', 'In review', '']]})
    if later:
        os.remove(os.path.join(excel, 'c.xlsx'))
        book(os.path.join(excel, 'd.xlsx'), {'Params': [HEAD, ['area', 7, 'm2', 'Alm', '', 'In review', '']]})
        return os.path.join(base, 'Study')
    if os.path.exists(os.path.join(excel, 'd.xlsx')):
        os.remove(os.path.join(excel, 'd.xlsx'))
    book(os.path.join(excel, 'b.xlsx'), {'Params': [HEAD, ['width', 4, 'm', 'Berg', '', 'OK-PSAR', 'Report 2'], ['length', 5, 'm', 'Berg', '', 'Preliminary', '']]})
    book(os.path.join(excel, 'c.xlsx'), {'Params': [HEAD, ['mass', 6, 'kg', 'Ceder', '', 'Preliminary', '']]})
    return os.path.join(base, 'Study')


BEFORE = [['Study/excel/a.xlsx', 'flow', 1, 'OK-PSAR'], ['Study/excel/a.xlsx', 'height', 2, 'Preliminary'], ['Study/excel/a.xlsx', 'depth', 3, 'In review'],
          ['Study/excel/b.xlsx', 'width', 4, 'OK-PSAR'], ['Study/excel/b.xlsx', 'length', 5, 'Preliminary'], ['Study/excel/c.xlsx', 'mass', 6, 'Preliminary']]
AFTER = [['Study/excel/a.xlsx', 'flow', 1.5, 'OK-PSAR'], ['Study/excel/a.xlsx', 'height', 2, 'OK-PSAR'], ['Study/excel/a.xlsx', 'depth', 3, 'In review'],
         ['Study/excel/b.xlsx', 'width', 4, 'OK-PSAR'], ['Study/excel/b.xlsx', 'length', 5, 'Preliminary'], ['Study/excel/d.xlsx', 'area', 7, 'In review']]

# Markup that would tell of itself if it ever became more than text, inside an attribute too. A sheet's name holds 31 characters.
BAD = '"><img src=x onerror=__p={}>'
EQUALS = '=1+cmd|A0'


def hostile(base):
    """A folder whose names and texts are all markup, a formula, or a word JavaScript has a meaning for."""
    root = os.path.join(base, BAD.format(1))
    name = BAD.format(2) + '.xlsx'
    ids = [BAD.format(3) + '.a', '"><svg onload=__p=4>', EQUALS, 'constructor', '__proto__', 'long.' + 'x' * 300, "a'b\"c&amp;d", BAD.format(22), 'long\x0btexts']
    rows = [[ids[0], 1, BAD.format(5), BAD.format(6), BAD.format(7), BAD.format(8), 'javascript:__p=9 https://example.org/a?b=1&c="><img src=x onerror=__p=10>'],
            [ids[0], 2, BAD.format(5), '=HYPERLINK("x")', '', 'OK-PSAR', ''],
            [ids[1], '=A1', '"m"', '__proto__', '=1+1', 'constructor', EQUALS],
            [ids[2], 3, '=m', 'constructor', EQUALS, 'OK-PSAR', '10.1000/<b>x</b>'],
            [ids[3], 4, 'm', 'toString', '', 'In review', ''], [ids[4], 5, 'm', '__proto__', '', '', ''],
            [ids[5], 6, 'm', 'Alm', 'line 1\nline 2 ' + 'word ' * 200, 'OK-PSAR', ''], [ids[6], 7, 'm', 'Alm', '', 'OK-PSAR', ''],
            [ids[7], BAD.format(23), 'm', 'Alm', BAD.format(24), BAD.format(25), ''],
            # As Excel writes the character that a line break in Word becomes when it is pasted; and more than a cell holds, put together.
            ['long_x000B_texts', 9, 'm', '=Alm_x000B_', 'one_x000B_two', 'OK-PSAR', 'r' * 20000], ['long_x000B_texts', 9, 'm', '=Alm_x000B_', '', 'OK-PSAR', 's' * 20000]]
    book(os.path.join(root, BAD.format(11), name), {BAD.format(12): [HEAD] + rows})
    book(os.path.join(root, 'plain ' + name), {'S': [HEAD, [ids[0], 9, 'm', 'Alm', '', 'Preliminary', '']]})
    book(os.path.join(root, 'nothing ' + name), {BAD.format(13): [['a', 'b'], [1, 2]]})
    junk(os.path.join(root, 'broken ' + name), b'PK\x03\x04 and no more')
    junk(os.path.join(root, 'bad ' + BAD.format(14) + '.toml'), b'= <img src=x onerror=__p=15>')
    return root, ids


# Every view, list, panel and hint of what is loaded, opened one after another; what markup made, if it made anything.
SEE_ALL = r"""
(async () => {
  const made = [], frame = () => new Promise((r) => setTimeout(r));
  const look = (where) => { const n = document.querySelectorAll('.qc :is(img:not(.kvot-fullwin-mark img), svg[onload], script), #qc-tip *').length; if (n || typeof __p !== 'undefined') made.push([where, n, typeof __p === 'undefined' ? '' : __p]); };
  restoring = true;
  for (const m of MATRICES) { matrixBy = m.key; showTab('overview'); render(); look('matrix ' + m.key); }
  columnsOn = new Set(PARAM_COLUMNS.map((c) => c.key));
  for (const tab of ['params', 'rows', 'files', 'cases', 'compare']) { showTab(tab); look(tab); }
  for (const part of ['books', 'sets']) { filesPart = part; for (const b of document.querySelectorAll('[data-open-book]')) if (!expanded.book.has(b.dataset.openBook)) expanded.book.add(b.dataset.openBook); showTab('files'); render(); look('files ' + part); }
  for (const f of FACETS) {
    const b = document.querySelector(`[data-facet="${f.key}"]`);
    if (b) { b.click(); await frame(); look('list ' + f.key); $('facet-pop').hidePopover(); }
    for (const o of facetOptions(f.key).slice(0, 12)) { setFilter(f.key, [o.value]); look('chip ' + f.key); }
    setFilter(f.key, facetOptions(f.key).map((o) => o.value)); look('chip of all, ' + f.key);
    clearFilters();
  }
  showTab('params');
  for (const e of model.params) { openParam(e.p); look('panel ' + e.id.slice(0, 40)); if ($('card-log')) { $('card-log').click(); look('log'); } }
  for (const el of document.querySelectorAll('[data-tip]')) { el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 200, clientY: 200 })); look('tip'); }
  for (const id of ['notes-btn', 'export-menu-btn', 'add-menu-btn']) if ($(id)) { $(id).click(); await frame(); look(id); $(id).click(); await frame(); }
  $('id-search').value = '"><img src=x onerror=__p=20>'; $('id-search').dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 200)); look('search');
  idList = takeIdList('"><img src=x onerror=__p=21>\n=1+1\nflow'); render(); look('pasted'); emptyFilters(); rerender();
  window.dispatchEvent(new Event('beforeprint')); look('print');
  showStatus('"><img src=x onerror=__p=26>', { files: [{ path: 'x', why: '"><img src=x onerror=__p=27>' }], actions: [{ label: '"><img src=x onerror=__p=28>', run() {} }] }); look('status');
  closeCard(); restoring = false;
  await new Promise((r) => setTimeout(r, 300)); look('at the end');
  return made;
})()
"""


async def two_ways(page, check, base):
    """A folder whose names have å, ä and ö, with its texts and its TOML files, written in both ways; its export has them as a keyboard writes them."""
    ev, seen = page.ev, {}
    lines = [['höjd', 4, 'm', 'Åsa', '', 'Preliminary', ''], ['läge', 'hög', '-', 'Åsa', '', 'OK-PSAR', 'Bärighet 1']]
    # A letter and a mark is NFD, one letter is NFC.
    for form in ('NFD', 'NFC'):
        def way(text):
            return unicodedata.normalize(form, text)
        root = os.path.join(base, form, way('Säkerhet'))
        lake = os.path.join(root, 'excel', way('ytnära'), way('sjö.xlsx'))
        rest, over = [[way(v) if isinstance(v, str) else v for v in line] for line in lines], os.path.join(os.path.dirname(lake), way('över.xlsx'))
        book(lake, {way('Blad å'): [HEAD, ['djup', 3, 'm', 'Åsa', '', 'OK-PSAR', ''], *rest]})
        book(over, {f'Del {k}': [HEAD, [f'bredd {k}', k, 'm', 'Åsa', '', 'OK-PSAR', '']] for k in range(1, 9)})
        book(os.path.join(root, 'qc', way('påse.xlsx')), {'Data': [EXPORT_HEAD, ['Blad å.höjd', None, 4, 'const', 'x.h5', '/Users/x/data/excel/ytnära/sjö.xlsx', 'Blad å', 3, None, None]]})
        os.makedirs(os.path.join(root, 'config'))
        for name, text in {'link.toml': '["påse"]\nfiles = ["sjö"]\n', 'data.toml': '["sjö"]\npath = "ytnära"\n', 'CC1.toml': 'parameter_files = "påse.h5"\n'}.items():
            with open(os.path.join(root, 'config', name), 'w', encoding='utf-8') as f:
                f.write(way(text))
        await page.open()
        await page.drop([root])
        seen[form] = [await ev("[loadedFiles, [...new Set(rows.map((r) => r.who))], rows.map((r) => r.id), exportFiles.map((e) => [e.trace.traced, e.stale]), cases.list.map((c) => c.data.map((d) => [d.found, d.keys.length]))]"),
                      await ev("(() => { searchAll = true; $('id-search').value = 'SJÖ åsa hög'; rerender(); const n = filterState().params.length; clearFilters(); searchAll = false; return n; })()"),
                      await ev("takeIdList('ho\\u0308jd').missing")]
        await page.click('[data-facet="sheet"]')
        await page.type('sjo\u0308')
        seen[form].append(await ev("[...document.querySelectorAll('.qc-pop-list li:not([hidden]) .opt-text')].map((x) => x.firstChild.textContent.trim())"))
        await ev("$('facet-pop').hidePopover()")
        book(lake, {way('Blad å'): [HEAD, ['djup', 3.5, 'm', 'Åsa', '', 'OK-PSAR', ''], *rest]})
        os.remove(over)
        await page.read_after(lambda: page.click('#again-btn'))
        seen[form].append([await ev(SAYS), await ev('rows.map((r) => r.value)')])
        await page.choose('#folder-input', [root])
        seen[form].append([await ev(SAYS), await ev('[...places.keys()]')])
    want = [[['Säkerhet/excel/ytnära/över.xlsx', 'Säkerhet/excel/ytnära/sjö.xlsx', 'Säkerhet/qc/påse.xlsx'], ['Åsa'], [*(f'bredd {k}' for k in range(1, 9)), 'djup', 'höjd', 'läge'], [[1, False]], [[['Säkerhet/excel/ytnära/sjö.xlsx', 1]]]], 1, [], ['sjö.xlsx › Blad å'],
            ['1 workbook read from 1 folder: 3 data points. 4 other files are as they were. 1 file no longer there is taken away. 1 parameter changed and 8 are gone.', [3.5, 4, 'hög']],
            ['Nothing has changed: the 5 files are as they were when they were read.', ['Säkerhet']]]
    check(seen == {'NFD': want, 'NFC': want}, 'a name with å, ä and ö is one name, whichever way it is written: traced, searched, listed and read again', seen)
    # A snapshot of the page's first versions has the names as that computer wrote them.
    name, data = await page.saved('saveSnapshot()')
    path = os.path.join(base, 'NFD', name)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(unicodedata.normalize('NFD', data.decode()))
    await page.drop([path])
    check(await ev("[currentChanges().lines.length, currentChanges().notRead, snapshot.count]") == [0, 0, 3], 'and a snapshot in which they are written the other way is of the same parameters', await ev("[currentChanges().lines, currentChanges().notRead]"))


async def visits(page, check, root, read):
    """The folders of earlier visits. The browser's dialog is stood in for by one that gives a folder of the browser's own storage."""
    ev, until, click = page.ev, page.until, page.click
    await ev("""(async () => {
      for (const f of await Kept.folders()) await Kept.forget(f.id);
      const top = await navigator.storage.getDirectory();
      window.__make = async (name, bytes) => { const d = await top.getDirectoryHandle(name, { create: true }), f = await d.getFileHandle('a.xlsx', { create: true }), w = await f.createWritable(); await w.write(Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))); await w.close(); return d; };
    })()""")
    with open(os.path.join(root, 'excel', 'a.xlsx'), 'rb') as f:
        data = base64.b64encode(f.read()).decode()
    await ev('renderKept()')
    check(await ev("$('kept').hidden"), 'on a first visit there is no list of folders')
    await ev(f"__make('Visit 1', {json.dumps(data)}).then(d => {{ window.showDirectoryPicker = async () => d; }})")
    says = await read(lambda: click('#folder-btn'))
    check(says == '1 workbook read from 1 folder: 3 data points.', 'Choose a folder reads what the browser’s dialog gives', says)
    for k in range(2, 6):
        await ev(f"__make('Visit {k}', {json.dumps(data)}).then(openPlace)")
        await page.settled()
    await ev('Kept.folders().then(l => l.length)')
    await page.open()
    await until("!$('kept').hidden")
    check(await ev(KEPT) == ['Visit 5', 'Visit 4', 'Visit 3', 'Visit 2'], 'on the next visit the last four folders are there to open, the latest first', await ev(KEPT))
    says = await read(lambda: click('#kept [data-kept]'))
    check(says == '1 workbook read from 1 folder: 3 data points.' and await ev('rows[0].path') == 'Visit 5/a.xlsx', 'one of them is read by a press', says)
    # The start page draws the list when the browser's database has answered; a press on it that has begun by then is not lost.
    await ev("$('reset-btn').click()")
    x, y = await ev("(() => { const r = document.querySelector('#kept [data-forget]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
    for kind in ('mouseMoved', 'mousePressed', 'mouseReleased'):
        if kind == 'mouseReleased':
            await ev('renderKept()')
        await page.send('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'none' if kind == 'mouseMoved' else 'left', 'clickCount': 0 if kind == 'mouseMoved' else 1})
    await until(f"{KEPT}.length === 3")
    check(await ev(KEPT) == ['Visit 4', 'Visit 3', 'Visit 2'] and await ev("document.activeElement.textContent") == 'Visit 4', 'one can be forgotten, and the keyboard stays in the list', await ev('document.activeElement.outerHTML'))
    await ev("navigator.storage.getDirectory().then(top => top.removeEntry('Visit 4', { recursive: true }))")
    says = await read(lambda: click('#kept [data-kept]'))
    check(says == 'Not read: “Visit 4” is not where it was.', 'one that is gone is said to be', says)
    says = await read("openPlace({ name: 'Locked', kind: 'directory', queryPermission: async () => 'prompt', requestPermission: async () => 'denied' })")
    check(says == 'The files could not be read: permission to read it was not given.', 'and so is one the browser may not read', says)
    await ev("(async () => { for (const f of await Kept.folders()) await Kept.forget(f.id); await renderKept(); })()")
    check(await ev("$('kept').hidden"), 'with none left, the list goes')


async def test(page, base, check):
    ev, until, click = page.ev, page.until, page.click

    async def read(action):
        """Press or do what makes the page read, wait for it, and return its message."""
        await page.read_after(action if callable(action) else lambda: ev(action))
        return await ev(SAYS)

    async def looked():
        """The reader comes back to the page: what the Read again button says once the files have been asked."""
        await ev("lookedAt = 0; window.dispatchEvent(new Event('focus'))")
        await until('!looking && (lookedAt > 0 || !fileHandles.size)')
        return await ev("[$('again-btn').textContent, $('again-btn').title, $('again-btn').classList.contains('news')]")

    # ---- 1. Read again, by the browser's handle to the folder.
    root = study(base)
    await page.open()
    await page.drop([root])
    check(await ev(ROWS) == BEFORE, 'a folder is dropped and read', await ev(ROWS))
    check(await ev("[...places.values()].map(p => [p.name, !!p.handle, !!p.entry])") == [['Study', not page.safari, True]], 'the browser has given its entry, and Chrome a handle', await ev('[...places.values()].map(p => p.name)'))
    check(await looked() == ['Read again', 'Look in the same folders again, and read what has changed', False], 'nothing has changed on the disk', await looked())
    says = await read(lambda: click('#again-btn'))
    check(says == 'Nothing has changed: the 3 files are as they were when they were read.', 'Read again finds nothing new', says)
    study(base, later=True)
    check(await looked() == (['Read again', 'Look in the same folders again, and read what has changed', False] if page.safari else ['Read again: 2 files changed', 'Changed since they were read: a.xlsx and c.xlsx', True]),
          'back at the page, the button says what has changed on the disk, where the browser tells', await looked())
    says = await read(lambda: click('#again-btn'))
    check(says == '2 workbooks read from 1 folder: 4 data points. 1 other file is as it was. 1 file no longer there is taken away. 2 parameters changed, 1 is new and 1 is gone.' and await ev(ROWS) == AFTER,
          'only what has changed is read, and the page says what became of the parameters', [says, await ev(ROWS)])
    check((await ev("$('again-btn').textContent")) == 'Read again', 'and the button has nothing more to say')
    await click('#status-actions button')
    lines = await ev(LINES)
    check(await ev('activeTab') == 'compare' and lines == [
        ['flow approved then and now', 'Value 1 → 1.5', 'a.xlsx'], ['height', 'QC status Preliminary → OK-PSAR', 'a.xlsx'], ['mass', 'Gone Preliminary 6 kg', 'c.xlsx'], ['area', 'New In review 7 m2', 'd.xlsx']],
        'Show what changed lists it, then and now', lines)
    states = await ev("[...document.querySelectorAll('#states-body tr')].map(tr => [...tr.children].slice(0, 2).map(td => td.innerText.replace(/\\s+/g, ' ').trim()))")
    check(states[0][0].startswith('Before the last reading, ') and states[0][0].endswith(' 3 files that had changed') and states[0][1] == '4' and states[1][0] == 'Now', 'the state before the reading is one to compare with', states)
    await click('#compare-body .id-btn')
    await until("!$('card').hidden")
    panel = await ev("$('card').innerText.replace(/\\s+/g, ' ')")
    check('Since before the last reading' in panel and 'Value 1 → 1.5' in panel, 'and the parameter’s panel says it too', panel)
    #    A file of it is new: the browser knows nothing of it until the folder is looked through.
    book(os.path.join(root, 'excel', 'e.xlsx'), {'Params': [HEAD, ['time', 8, 'yr', 'Alm', '', 'OK-PSAR', '']]})
    says = await read(lambda: click('#again-btn'))
    check(says.startswith('1 workbook read from 1 folder: 1 data point. 3 other files are as they were.'), 'a new workbook in the folder is found by Read again', says)
    os.remove(os.path.join(root, 'excel', 'e.xlsx'))
    says = await read(lambda: click('#again-btn'))
    check(says == 'Nothing has changed: the 3 files are as they were when they were read. 1 file no longer there is taken away. 1 parameter is gone.' and await ev("$('status-actions').textContent") == 'Show what changed',
          'and one that has gone is taken away, and can be shown', says)
    #    The folder itself is gone: what was read stays.
    os.rename(root, root + ' moved')
    says = await read(lambda: click('#again-btn'))
    check(says == 'Not read again: “Study” is not where it was. What was read before stands.' and await ev(ROWS) == AFTER and await ev("$('status').classList.contains('error')"), 'a folder that is gone is said to be, and nothing is lost', [says, await ev('rows.length')])
    os.rename(root + ' moved', root)

    #    Names that a walk by the handle would leave out, without a word: the entry of the same drop has them.
    odd = ['Kd 2025:03.xlsx', 'what now?.xlsx', '~draft.xlsx']
    for k, name in enumerate(odd):
        book(os.path.join(base, 'Names', 'late ' if k else '', name), {'Params': [HEAD, [f'odd{k}', k, 'm', 'Alm', '', 'OK-PSAR', '']]})
    await page.drop([os.path.join(base, 'Names')])
    got = await ev("rows.filter(r => r.id.startsWith('odd')).map(r => r.path).sort()")
    seen = [] if page.safari else await ev("(async () => { const out = [], look = async (d) => { for await (const x of d.values()) if (x.kind === 'file') out.push(x.name); else await look(x); }; await look(places.get('Names').handle); return out; })()")
    check(got == sorted(['Names/' + odd[0], 'Names/late /' + odd[1], 'Names/late /' + odd[2]]) and seen == [], 'workbooks whose names the browser’s handle leaves out are read', [got, seen])
    #    A folder of the same name from another place is another folder, and is itself again when it is read again.
    if not page.safari:
        other = os.path.join(base, 'elsewhere', 'Study')
        book(os.path.join(other, 'excel', 'a.xlsx'), {'Params': [HEAD, ['flow', 100, 'm3/yr', 'Berg', '', 'In review', '']]})
        await page.drop([root])
        await page.drop([other])
        both = [await ev("rows.filter(r => r.id === 'flow').map(r => [r.path, r.value])"), await ev('[...places.keys()]')]
        await page.drop([other])
        check(both == [[['Study/excel/a.xlsx', 1.5], ['Study (2)/excel/a.xlsx', 100]], ['Study', 'Names', 'Study (2)']] and (await ev(SAYS)).startswith('Nothing has changed') and await ev('places.size') == 3,
              'a folder of the same name from another place is kept apart from the first', [both, await ev(SAYS), await ev('[...places.keys()]')])
    await page.drop([root])

    # ---- 2. By the folder's entry, where the browser gives no handle (Safari, Firefox).
    study(base)
    await ev("$('reset-btn').click(); window.__asHandle = DataTransferItem.prototype.getAsFileSystemHandle; DataTransferItem.prototype.getAsFileSystemHandle = undefined")
    await page.drop([root])
    check(await ev("[...places.values()].map(p => [p.name, !!p.handle, !!p.entry])") == [['Study', False, True]] and await ev(ROWS) == BEFORE, 'without handles a folder is read by its entry', await ev(ROWS))
    study(base, later=True)
    says = await read(lambda: click('#again-btn'))
    check(says.startswith('2 workbooks read from 1 folder: 4 data points. 1 other file is as it was. 1 file no longer there') and await ev(ROWS) == AFTER, 'and read again by it', [says, await ev(ROWS)])

    # ---- 3. By the older dialog, which gives the files and nothing to come back by.
    study(base)
    await ev("$('reset-btn').click(); window.__picker = window.showDirectoryPicker; window.showDirectoryPicker = undefined")
    await page.choose('#folder-input', [root])
    again = await ev("[$('again-btn').textContent, $('again-btn').title]")
    check(again == ['Read again…', 'Choose the same folder again; what has changed is read'] and await ev(ROWS) == BEFORE, 'a folder of the older dialog has to be chosen again, and the button says so', again)
    study(base, later=True)
    page.events.clear()
    await ev("window.__pressed = 0; $('folder-input').onclick = () => { window.__pressed++; }")
    await click('#again-btn')
    await ev('new Promise(r => setTimeout(r, 300))')
    check(await ev('window.__pressed') == 1 and (page.safari or len([e for e in page.events if e.get('method') == 'Page.fileChooserOpened']) == 1), 'the button opens the dialog', [e.get('method') for e in page.events])
    await page.choose('#folder-input', [root])
    check((await ev(SAYS)).endswith('2 parameters changed, 1 is new and 1 is gone.') and await ev(ROWS) == AFTER, 'and only what has changed is read', await ev(SAYS))
    await ev("window.showDirectoryPicker = window.__picker; DataTransferItem.prototype.getAsFileSystemHandle = window.__asHandle; $('reset-btn').click()")
    study(base)

    # ---- 4. The folders of earlier visits: only a browser that gives handles has them.
    if not page.safari:
        await visits(page, check, root, read)

    # ---- 5. A link to a view.
    await page.drop([root])
    await ev("showWith('params', { reviewer: ['Alm'], file: ['Study/excel/a.xlsx'] }); openParam(model.params.findIndex(e => e.id === 'height'))")
    await ev("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t; } } })")
    await click('#export-menu-btn')
    await click('#export-link-btn')
    await until('window.__copied')
    link, view = await ev('window.__copied'), "[activeTab, [...filters.reviewer], [...filters.file], $('card-title').textContent]"
    check(link.startswith(URL + '#view=') and (await ev(SAYS)).startswith('The link is copied.'), 'the menu copies a link to the view', link)
    seen = await ev(view)
    await ev("clearFilters(); closeCard(); showTab('files')")
    await page.go(link)
    await until("activeTab === 'params'")
    check(await ev(view) == seen and seen[1:] == [['Alm'], ['Study/excel/a.xlsx'], 'height'] and await ev('location.href') == URL and await ev('rows.length') == 6, 'opened where the files are, it shows the view, and the address is the page’s own again', [seen, await ev(view), await ev('location.href')])
    await page.send('Page.navigate', {'url': 'about:blank'})
    await page.open(link)
    check(await ev("[!$('link-note').hidden, location.href, !!model]") == [True, URL, False], 'opened before the files are there, it says what it waits for', await ev("[!$('link-note').hidden, location.href]"))
    await page.drop([os.path.join(root, 'excel')])
    got = await ev(view)
    check(got == ['params', ['Alm'], ['excel/a.xlsx'], 'height'] and await ev(IDS) == ['flow', 'height'], 'and shows it once they are, also when the folder begins lower down', got)
    broken = ['%7Bbad', quote('[1,2]'), quote('"x"'), quote(json.dumps({'tab': 'nope', 'status': 'x', 'ids': {'a': 1}, 'compare': 'zz', 'card': 5, 'q': {'x': 1}, 'by': 'constructor', 'part': 7})), quote(json.dumps({'tab': 'constructor', 'q': 5, 'compare': [{}, 'a']})),
              quote(json.dumps({'tab': 'compare', 'compare': ['nope', 'a', 'b'], 'status': [BAD.format(9)], 'reviewer': [None, 3, {}], 'ids': [None, '', BAD.format(9)], 'card': '\0'}))]
    for part in broken:
        await page.go(f'{URL}#view={part}')
        await until("location.hash === ''")
    await ev('new Promise(r => setTimeout(r, 200))')
    chips = await ev("[...$('active-filters').querySelectorAll('.qc-chip-text')].map(c => c.textContent)")
    check(await ev("typeof __p === 'undefined' && !document.querySelector('.qc-main img')") and not page.errors and chips == [f'Status: {BAD.format(9)}', f'ID: {BAD.format(9)}, not found'],
          'a broken link does no harm, and of an odd one only the words are taken', [page.errors, chips])
    await ev("clearFilters(); showTab('params')")
    check(len(await ev(IDS)) == 6, 'and the page works on', await ev(IDS))

    # ---- 6. Snapshots.
    await ev("$('reset-btn').click()")
    await page.drop([root])
    name, data = await page.saved("$('snapshot-save-btn').click()")
    snap = os.path.join(base, name)
    with open(snap, 'wb') as f:
        f.write(data)
    await page.open()
    await page.drop([snap])
    says = await ev(SAYS)
    check(says.startswith('Comparing with the snapshot of ') and says.endswith('(6 parameters). Add the workbooks to see what has changed since.') and not await ev("$('status').classList.contains('error')"), 'a snapshot dropped on the empty page is taken, and asks for the workbooks', says)
    study(base, later=True)
    await page.drop([root])
    lines = await ev("(showTab('compare'), " + LINES + ")")
    check([x[0] for x in lines] == ['flow approved then and now', 'height', 'area'] and '1 parameter of the earlier state is in workbooks that are not read here.' in await ev("$('compare-says').textContent"),
          'with the workbooks it shows what has changed since; a workbook that is not there may just not have been added', [lines, await ev("$('compare-says').textContent")])
    check(await ev("$('movement').hidden") is False and '1 changed status, 1 changed value' in await ev("(showTab('overview'), $('movement').textContent)"), 'and the overview has the movement', await ev("$('movement').textContent"))
    await page.drop([snap])
    check(await ev('snapshots.length') == 1, 'the same snapshot twice is one', await ev('snapshots.length'))
    old = {'two.json': {'kind': 'skb-qc-snapshot', 'version': 2, 'saved': '2026-01-02T03:04:05.000Z', 'params': {f'Study/excel/a.xlsx\0{i}': {'path': 'Study/excel/a.xlsx', 'id': i, 'status': s, 'reviewers': ['Alm']} for i, s in (('flow', 'Preliminary'), ('height', 'OK-PSAR'))}},
           'one.json': {'kind': 'skb-qc-snapshot', 'version': 1, 'saved': '2025-01-02T03:04:05.000Z', 'params': {'flow': {'status': 'In review', 'reviewers': ['Alm']}}}}
    for file, state in old.items():
        with open(os.path.join(base, file), 'w', encoding='utf-8') as f:
            json.dump(state, f)
        await page.drop([os.path.join(base, file)])
    told = await ev("snapshots.map((s) => { compareWith(s); return [s.version, s.count, " + LINES + ".find(l => l[0].startsWith('flow')), /statuses and reviewers only/.test($('compare-says').textContent)]; })")
    check(told[0][:2] == [1, 1] and told[0][2] == ['flow', 'QC status In review → OK-PSAR', 'a.xlsx'] and told[0][3] and told[1][:2] == [2, 2] and told[1][2] == ['flow', 'QC status Preliminary → OK-PSAR', 'a.xlsx'] and told[1][3] and told[2][0] == 3 and not told[2][3],
          'snapshots of the page’s first two versions are read, and what they lack is said', told)
    with open(os.path.join(base, 'empty.json'), 'w', encoding='utf-8') as f:
        json.dump({'kind': 'skb-qc-snapshot', 'version': 9}, f)
    with open(os.path.join(base, 'other.json'), 'w', encoding='utf-8') as f:
        json.dump({'kind': 'something else'}, f)
    await page.drop([os.path.join(base, 'empty.json')])
    st = await ev(STATUS)
    check(st['error'] and 'could not be read as a snapshot: it holds no parameters' in st['text'] + ' '.join(st['files']) and await ev('snapshots.length') == 3, 'a snapshot without parameters is refused', st)
    await page.drop([os.path.join(base, 'other.json')])
    check((await ev(SAYS)).startswith('There is no workbook') and (await ev(SAYS)).endswith('only 1 other file.'), 'and another JSON file is no snapshot', await ev(SAYS))

    # ---- 7. The example makes way for the reader's own files.
    await ev("$('reset-btn').click()")
    await page.example()
    await page.drop([root])
    check(await ev(ROWS) == AFTER and await ev('snapshots.length') == 0 and not await ev("$('again-btn').hidden"), 'the example makes way for a folder of one’s own', await ev("[rows.length, snapshots.length]"))

    # ---- 8. Names and texts that are markup, formulas, or words with a meaning in JavaScript.
    await ev("$('reset-btn').click()")
    bad, ids = hostile(base)
    await page.drop([bad])
    got = await ev("[rows.length, [...new Set(rows.map(r => r.id))], $('status-files').querySelectorAll('li').length]")
    check(got[0] == 12 and got[1] == [*ids] and got[2] == 3, 'a folder of names and texts that are markup is read as it stands', [got, await ev(SAYS)])
    evil = {'kind': 'skb-qc-snapshot', 'version': 2, 'saved': '2026-01-02T03:04:05Z', 'params': {f'{BAD.format(1)}/{BAD.format(11)}/{BAD.format(2)}.xlsx\0{i}': {'path': f'{BAD.format(1)}/{BAD.format(11)}/{BAD.format(2)}.xlsx', 'id': i, 'status': BAD.format(16), 'reviewers': [BAD.format(17)]} for i in ids[:4] + ['gone ' + BAD.format(18)]}}
    with open(os.path.join(base, BAD.format(19) + '.json'), 'w', encoding='utf-8') as f:
        json.dump(evil, f)
    await page.drop([os.path.join(base, BAD.format(19) + '.json')])
    made = await ev(SEE_ALL)
    check(made == [], 'in every view, list, panel and hint they are text', made)
    counts = await ev("[facetOptions('reviewer'), facetOptions('status')].map(l => l.map(o => o.value).sort())")
    check(counts == [sorted([BAD.format(6), '=HYPERLINK("x")', '__proto__', 'constructor', 'toString', 'Alm', '=Alm']), sorted(['Mixed', 'constructor', 'OK-PSAR', 'In review', '(Blank)', 'Preliminary', BAD.format(25)])], 'and each is a value like any other in the filters', counts)
    for button, id_at in (('export-params-btn', None), ('export-btn', None), ('export-files-btn', None), ('export-compare-btn', None)):
        name, data = await page.saved(f"$('{button}').click()")
        table = list(csv.reader(io.StringIO(data.decode('utf-8-sig')), delimiter=';'))
        check(len(table) > 1 and len({len(r) for r in table}) == 1, f'{name} has its lines in one piece', [len(r) for r in table])
    name, data = await page.saved("$('export-xlsx-btn').click()")
    wb = load_workbook(io.BytesIO(data))
    formulas = [(ws.title, c.coordinate, c.value) for ws in wb for row in ws.iter_rows() for c in row if c.data_type == 'f']
    cells = {str(c.value) for row in wb['Parameters'].iter_rows() for c in row}
    check(formulas == [] and {ids[0], ids[2], ids[4], ids[6]} <= cells and '=HYPERLINK("x")' in {c.value for row in wb['Summary'].iter_rows() for c in row}, 'in the Excel workbook a text beginning with "=" is text', [formulas[:5], wb.sheetnames])
    line = next(([str(c.value) for c in row] for row in wb['Parameters'].iter_rows() if row[2].value == 'long texts'), None)
    longest = max(line, key=len) if line else ''
    check(line and '=Alm' in line and 'one two' in line and len(longest) == 32767 and longest.startswith('rrr') and longest.endswith('s…'), 'and it has no character that Excel cannot read, nor a text longer than a cell holds', [t[:60] for t in line or cells])
    name, data = await page.saved("$('export-work-btn').click()")
    wb = load_workbook(io.BytesIO(data))
    check(not [c for ws in wb for row in ws.iter_rows() for c in row if c.data_type == 'f'] and len(wb.sheetnames) == len({s.lower() for s in wb.sheetnames}), 'and in the work list, whose sheets have names Excel takes', wb.sheetnames)
    check(await ev("typeof __p === 'undefined'"), 'and nothing of it ever ran')

    # ---- 9. Letters written in two ways.
    await two_ways(page, check, base)

    # ---- 10. Opened from disk: no module, no worker, and the older reader does the work.
    if page.safari:
        return
    page.errors, before = [], page.errors
    path = pathlib.Path(__file__).resolve().parents[2] / 'skb_qa_summary.html'
    await page.open(path.as_uri())
    await page.drop([root])
    check(await ev('location.protocol') == 'file:' and await ev(ROWS) == AFTER and await ev("typeof XLSX") == 'object', 'opened from disk, the page reads a folder too', [await ev(SAYS), await ev(ROWS)])
    await click('#tab-btn-params')
    await click('#params-body .id-btn')
    check(await ev("$('card-title').textContent") == 'flow', 'and works', await ev("$('card-title').textContent"))
    #    What Chrome says of a module it will not load from disk is no fault of the page.
    page.errors = before + [e for e in page.errors if 'has been blocked by CORS policy' not in e and 'Failed to load' not in e]
    shutil.rmtree(bad, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(run(test))

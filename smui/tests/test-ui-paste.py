#!/usr/bin/env python3
"""smui.html in a real browser: tables from copied cells (smui-paste.js), and cells pasted into a table.

File > New Table from Clipboard… and Home's button open a dialog with a box
to paste into: what the table will be is said and shown under it (rows,
columns, the separator, whether the first row is the names, each column's
kind, the first five rows and eight columns), read again when the text or a
choice changes; Make Table adds it under a name no open table has, and
makes none of nothing. A paste on the page itself opens the dialog with
what was pasted, Enter making the table; a paste in a text field, in the
grid or while a dialog is open is left to them, a paste of blanks does
nothing, and files pasted open as dropped ones do. In the grid, cells
pasted past the last column make columns (numbers numeric, anything else
text), one step of Undo. The dialog's (i); a phone; the dark theme.

No clipboard is read or written: every paste is an event made by the test.

Start a server on the repository root and headless Chrome (the recipe is in
../../rb/tests/README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults 8791, 9291),
then

    python3 smui/tests/test-ui-paste.py

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every
check passes.
"""
import asyncio
import json
import os
import sys

from cdp import BASE, Checks, open_page

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()

HELPERS = r'''
// a paste, as the browser gives it: on what has the keyboard, or on a given element
window.__paste = (text, { on = null, files = [] } = {}) => {
  const dt = new DataTransfer();
  if (text != null) dt.setData('text/plain', text);
  for (const f of files) dt.items.add(f);
  const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
  (on || (document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body)).dispatchEvent(ev);
  return ev.defaultPrevented;
};
window.__dlg = () => {
  const d = document.querySelector('.sm-paste-dialog'); if (!d) return null;
  const f = Object.fromEntries([...d.querySelectorAll('.sm-form label')].map((l) => [l.textContent, document.getElementById(l.htmlFor)]));
  return { title: d.querySelector('.sm-dialog-head h2').textContent, text: d.querySelector('.sm-paste-text').value, says: d.querySelector('.sm-paste-says').textContent,
    error: d.querySelector('.sm-paste-says').classList.contains('is-error'),
    head: [...d.querySelectorAll('.sm-paste-preview thead th')].map((th) => [...th.childNodes].map((n) => n.textContent).join(' | ')),
    rows: [...d.querySelectorAll('.sm-paste-preview tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent)),
    name: f['Table name'].value, fields: Object.keys(f), choices: Object.fromEntries(Object.entries(f).filter(([, e]) => e.tagName === 'SELECT').map(([k, e]) => [k, [...e.options].map((o) => o.textContent + (o.selected ? ' *' : ''))])),
    buttons: [...d.querySelectorAll('.sm-dialog-foot button')].map((b) => b.textContent + (b.classList.contains('primary') ? ' *' : '')),
    focus: document.activeElement ? (document.activeElement.className || document.activeElement.tagName) : null, info: !!d.querySelector('.sm-dialog-head .info-btn') };
};
window.__type = async (text) => { const b = document.querySelector('.sm-paste-text'); b.value = text; b.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 260)); return __dlg(); };
window.__choose = (label, value) => { const d = document.querySelector('.sm-paste-dialog'); const l = [...d.querySelectorAll('.sm-form label')].find((x) => x.textContent === label); const e = document.getElementById(l.htmlFor); e.value = value; e.dispatchEvent(new Event('change', { bubbles: true })); return __dlg(); };
window.__press = (label) => { [...document.querySelectorAll('.sm-paste-dialog .sm-dialog-foot button')].find((b) => b.textContent === label).click(); return new Promise((r) => setTimeout(r, 150)); };
window.__table = (t) => ({ name: t.name, rows: t.nrows, source: t.source, columns: t.columns.map((c) => [c.name, c.dataType, c.modelingType, c.format ? c.format.kind : null, Array.from(c.values, (v) => (SM.table.isMissing(v) ? null : v))]) });
window.__toast = () => { const t = document.querySelector('.sm-toast'); return t ? t.textContent : null; };
window.__dialogs = () => document.querySelectorAll('.sm-modal-back').length;
'''

CELLS = 'name\tage\tborn\theight\nAnna\t34\t1990-05-17\t1,68\nBo\t\t1985-01-02\t1,80\nCecilia\t29\tNA\t.'


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.5)
        await page.shot(os.path.join(SHOTS, name))


async def started(page):
    for _ in range(120):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.paste)'):
            break
        await asyncio.sleep(0.25)
    await page.ev(HELPERS)


async def click_on(page, expr):
    xy = await page.ev(f'''(() => {{ const e = {expr}; if (!e) return null; e.scrollIntoView({{ block: 'nearest' }}); const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; }})()''')
    if not xy:
        return False
    await page.click(*xy)
    await asyncio.sleep(0.25)
    return True


async def main():
    page = await open_page(BASE + '/smui.html')
    await started(page)

    # ---- the dialog, from Home and from the menu --------------------------------------------------------------------------------
    check('Home has the button, after New empty table', await page.ev('[...SM.app.homeEl.querySelectorAll(".sm-homebtns button")].map((b) => b.textContent)'),
          ['Open a file…', 'Open a web address…', 'statsmodels datasets…', 'New empty table', 'Table from clipboard…', 'New notebook', 'JSL to Python…'])
    check('File has New Table from Clipboard… after New Data Table', await page.ev('(() => { const l = SM.app.menuItems("File").map((i) => i.label); const k = l.indexOf("New Table from Clipboard…"); return [k > 0, l[k - 1]]; })()'), [True, 'New Data Table'])
    await click_on(page, '[...SM.app.homeEl.querySelectorAll(".sm-homebtns button")].find((b) => b.textContent === "Table from clipboard…")')
    d = await page.ev('__dlg()')
    check('the button opens New Table from Clipboard: the box to paste into has the keyboard, nothing is pasted yet',
          (d['title'], d['text'], d['says'], d['error'], d['head'], d['focus'], d['info']), ('New Table from Clipboard', '', 'Nothing pasted yet.', False, [], 'sm-paste-text', True))
    check('its fields and their choices, Automatic chosen in each', (d['fields'], d['choices'], d['name'], d['buttons']),
          (['Table name', 'Columns separated by', 'First row', 'Second row', 'Decimal mark', 'Dates'],
           {'Columns separated by': ['Automatic *', 'Tab', 'Comma', 'Semicolon', 'Blanks', 'Vertical bar'], 'First row': ['Automatic *', 'The column names', 'Data'], 'Second row': ['Automatic *', 'Units, for the names', 'Data'],
            'Decimal mark': ['Automatic *', 'Point (1.5)', 'Comma (1,5)'], 'Dates': ['Automatic *', 'Day, month, year', 'Month, day, year', 'Year, month, day', 'Leave them as text']},
           'Pasted', ['Cancel', 'Make Table *']))
    audit = json.loads(await page.ev('JSON.stringify(KvotInfo.audit())'))
    check('the dialog\'s (i) has its topic, and its Read more a place in Help', (audit['noTopic'], audit['brokenMore']), ([], []))
    await click_on(page, 'document.querySelector(".sm-paste-dialog .sm-dialog-head .info-btn")')
    check('the (i) explains the fields', await page.ev('(() => { const p = document.querySelector(".info-panel"); return p && !p.hidden ? [p.querySelector(".info-panel-title").textContent, [...p.querySelectorAll("h3, h4")].map((h) => h.textContent)] : null; })()'),
          ['New Table from Clipboard', ['Fields', 'What the table gets', 'Into a table that is open']])
    await page.ev('KvotInfo.close()')
    await page.ev('__press("Make Table")')
    check('Make Table with nothing pasted makes nothing, and the dialog stays', await page.ev('[SM.app.tables.length, __dialogs(), document.activeElement.className]'), [0, 1, 'sm-paste-text'])

    # ---- what the table will be, as the text and the choices change --------------------------------------------------------------
    d = await page.ev(f'__type({json.dumps(CELLS)})')
    check('cells copied in a spreadsheet: rows, columns, tabs, the names from the first row',
          d['says'], '3 rows × 4 columns, separated by tabs; the first row is the column names.')
    check('... each column with its kind: text, a number, a date, a number with a decimal comma', d['head'], ['name | text', 'age | number', 'born | date', 'height | number'])
    check('... and the rows as they are read: a missing number a dot, a missing date and NA missing', d['rows'], [['Anna', '34', '1990-05-17', '1.68'], ['Bo', '•', '1985-01-02', '1.8'], ['Cecilia', '29', '•', '•']])
    await shot(page, 'paste-01-dialog.png')
    d = await page.ev('__choose("First row", "data")')
    check('First row: Data makes it a row, the columns called Column 1 on, every column text but for its numbers',
          (d['says'], d['head'], d['rows'][0]), ('4 rows × 4 columns, separated by tabs; the first row is data.', ['Column 1 | text', 'Column 2 | text', 'Column 3 | text', 'Column 4 | text'], ['name', 'age', 'born', 'height']))
    d = await page.ev('__choose("First row", "auto")')
    d = await page.ev('__choose("Decimal mark", "point")')
    check('Decimal mark: Point leaves 1,68 as text', d['head'][3], 'height | text')
    d = await page.ev('__choose("Decimal mark", "auto")')
    d = await page.ev('__choose("Columns separated by", ",")')
    check('Columns separated by: Comma splits at the commas instead',
          (d['says'], d['head'][:1]), ('3 rows × 2 columns, separated by commas; the first row is the column names.', ['name age born height | text']))
    d = await page.ev('__choose("Columns separated by", "auto")')
    d = await page.ev('__type("1 2 3\\n4 5 6\\n7 8 9")')
    check('rows of numbers with blanks between: three columns, the first row data', (d['says'], d['head'], d['rows']),
          ('3 rows × 3 columns, separated by blanks; the first row is data.', ['Column 1 | number', 'Column 2 | number', 'Column 3 | number'], [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']]))
    d = await page.ev('__type("12\\n15\\n1 234,5")')
    check('one number a line is one column (no separator is named)', (d['says'], d['head']), ('3 rows × 1 column; the first row is data.', ['Column 1 | number']))
    d = await page.ev('__type("a;b\\n1;2\\n3;4")')
    check('semicolons are found', d['says'], '2 rows × 2 columns, separated by semicolons; the first row is the column names.')
    wide = '\t'.join(f'c{i}' for i in range(1, 12)) + '\n' + '\n'.join('\t'.join(str(r * 100 + i) for i in range(1, 12)) for r in range(1, 9))
    d = await page.ev(f'__type({json.dumps(wide)})')
    check('a large paste shows eight columns and five rows, and says how many more there are',
          (d['says'], len(d['head']), d['head'][-1], len(d['rows']), d['rows'][-1], d['rows'][0][-2:]),
          ('8 rows × 11 columns, separated by tabs; the first row is the column names.', 9, '… 3 more', 6, ['… 3 more rows'], ['108', '']))
    d = await page.ev('__type("  \\n \\t ")')
    check('blanks alone are nothing pasted', (d['says'], d['head']), ('Nothing pasted yet.', []))
    d = await page.ev(f'__type({json.dumps("<b>x</b>" + chr(9) + "<img src=q onerror=window.__x=1>" + chr(10) + "1" + chr(9) + "<i>t</i>")})')
    check('what is pasted is text: a name or a cell with markup is shown as written, and nothing of it runs',
          (d['head'], d['rows'], await page.ev('[document.querySelectorAll(".sm-paste-preview b, .sm-paste-preview img, .sm-paste-preview i").length, typeof window.__x]')),
          (['<b>x</b> | number', '<img src=q onerror=window.__x=1> | text'], [['1', '<i>t</i>']], [0, 'undefined']))

    # ---- Make Table -----------------------------------------------------------------------------------------------------------
    await page.ev(f'__type({json.dumps(CELLS)})')
    await page.ev('__press("Make Table")')
    r = await page.ev('({ dialogs: __dialogs(), toast: __toast(), front: SM.app.activeTab.title, t: __table(SM.app.tables[0]) })')
    born = await page.ev('[SM.io.parseDate("1990-05-17"), SM.io.parseDate("1985-01-02")]')
    check('Make Table adds the table and shows it', (r['dialogs'], r['toast'], r['front']), (0, 'New table Pasted: 3 rows × 4 columns', 'Pasted'))
    check('... its columns as the dialog showed them: text nominal, numbers continuous, the dates with a date format',
          r['t'], {'name': 'Pasted', 'rows': 3, 'source': 'pasted from the clipboard', 'columns': [
              ['name', 'character', 'nominal', None, ['Anna', 'Bo', 'Cecilia']], ['age', 'numeric', 'continuous', None, [34, None, 29]],
              ['born', 'numeric', 'continuous', 'date', [born[0], born[1], None]], ['height', 'numeric', 'continuous', None, [1.68, 1.8, None]]]})

    # ---- a paste on the page itself ---------------------------------------------------------------------------------------------
    await page.ev('SM.app.showTab(SM.app.homeTab); document.activeElement.blur()')
    took = await page.ev(f'__paste({json.dumps("x,y" + chr(10) + "1,2" + chr(10) + "3,4")})')
    await asyncio.sleep(0.3)
    d = await page.ev('__dlg()')
    check('a paste on the page opens the dialog with what was pasted, read already, Make Table having the keyboard',
          (took, d['text'], d['says'], d['head'], d['focus'].split(' ')[0:2], d['name']), (True, 'x,y\n1,2\n3,4', '2 rows × 2 columns, separated by commas; the first row is the column names.', ['x | number', 'y | number'], ['sm-btn', 'primary'], 'Pasted 2'))
    await page.key('Enter', code='Enter', text='\r')
    await asyncio.sleep(0.4)
    check('... and Enter makes the table, under a name no open table has',
          await page.ev('[__dialogs(), SM.app.tables.map((t) => t.name), SM.app.tables[1].columns.map((c) => Array.from(c.values))]'), [0, ['Pasted', 'Pasted 2'], [[1, 3], [2, 4]]])
    took = await page.ev('''(() => { SM.app.showTab(SM.app.homeTab); return [__paste('  \\n '), __paste(''), __dialogs()]; })()''')
    check('a paste of blanks, or of nothing, is left alone', took, [False, False, 0])
    # a text field, the grid, a dialog: theirs
    r = await page.ev('''(async () => { const f = document.querySelector('.sm-side input'); f.focus(); const inField = __paste('a\\tb\\n1\\t2', { on: f });
      const n0 = __dialogs();
      SM.app.showTab(SM.app.tabOf(SM.app.tables[1])); const g = SM.app.grids.get(SM.app.tables[1].id); g.cursor = { row: 0, col: 0 }; g.scroller.focus();
      const inGrid = __paste('9\\t8', { on: g.scroller }); const n1 = __dialogs();
      SM.app.showTab(SM.app.homeTab);
      SM.paste.open(SM.app); await new Promise((r) => setTimeout(r, 120));
      const inDialog = __paste('a\\tb\\n1\\t2', { on: document.querySelector('.sm-paste-dialog .sm-dialog-head') }); const overDialog = __paste('a\\tb\\n1\\t2', { on: document.body });
      const n2 = __dialogs(); document.querySelector('.sm-paste-dialog .sm-dialog-x').click();
      return { inField, n0, inGrid, n1, grid: SM.app.tables[1].columns.map((c) => Array.from(c.values)), inDialog, overDialog, n2 }; })()''')
    check('a paste in a text field is the field\'s, in the grid the grid\'s (the cells go into the table), and with a dialog open nobody\'s',
          r, {'inField': False, 'n0': 0, 'inGrid': True, 'n1': 0, 'grid': [[9, 3], [8, 4]], 'inDialog': False, 'overDialog': False, 'n2': 1})
    # on a report's tab too (no engine is needed for the tab to be there)
    r = await page.ev('''(async () => { const t = SM.app.tables[0]; const rep = SM.app.openReport(SM.platforms.get('distribution'), { roles: { y: [t.columns[1].id] }, options: {} }, t);
      document.activeElement.blur(); const took = __paste('p\\tq\\n1\\t2', { on: rep.body }); await new Promise((r) => setTimeout(r, 150));
      const d = __dlg(); document.querySelector('.sm-paste-dialog .sm-dialog-x').click(); SM.app.closeReport(rep, { record: false }); return [took, d && d.head]; })()''')
    check('a paste on a report\'s tab opens the dialog as well', r, [True, ['p | number', 'q | number']])
    # files
    r = await page.ev('''(async () => { SM.app.showTab(SM.app.homeTab); const n = SM.app.tables.length;
      const took = __paste(null, { files: [new File(['u,v\\n1,2\\n3,4\\n5,6'], 'copied.csv', { type: 'text/csv' })] });
      for (let i = 0; i < 40 && SM.app.tables.length === n; i++) await new Promise((r) => setTimeout(r, 100));
      const t = SM.app.tables[SM.app.tables.length - 1];
      const picture = __paste(null, { files: [new File([new Uint8Array([137, 80, 78, 71])], 'shot.png', { type: 'image/png' })] });
      await new Promise((r) => setTimeout(r, 200));
      return { took, dialogs: __dialogs(), name: t.name, size: [t.nrows, t.columns.length], picture, tables: SM.app.tables.length - n }; })()''')
    check('a file pasted (copied in the Finder or the Explorer) opens as a dropped one does; a picture is left alone',
          r, {'took': True, 'dialogs': 0, 'name': 'copied', 'size': [3, 2], 'picture': False, 'tables': 1})
    r = await page.ev('''(async () => { SM.app.showTab(SM.app.homeTab); const n = SM.app.tables.length;
      const took = __paste(null, { files: [new File(['<table><tr><th>u</th><th>v</th></tr><tr><td>1</td><td>2</td></tr></table>'], 'sida.HTML')] });
      for (let i = 0; i < 40 && SM.app.tables.length === n; i++) await new Promise((r) => setTimeout(r, 100));
      const t = SM.app.tables[SM.app.tables.length - 1], kinds = SM.app.fileInput.accept.split(',');
      return [took, t.name, t.nrows, t.columns.map((c) => c.name), kinds.filter((x) => !SM.app.opens(`a.b${x}`)), ['shot.png', 'csv', 'a.csv.zip', ''].filter((x) => SM.app.opens(x)), __toast()]; })()''')
    check('... any that File > Open takes, by the same list', r, [True, 'sida', 1, ['u', 'v'], [], [], 'Opened sida.HTML: 1 row × 2 columns'])

    # ---- cells pasted into a table: past the last column they make columns -------------------------------------------------------
    PASTE_IN = '''(async (text, row, col) => { const t = SM.app.current, g = SM.app.grid; g.cursor = { row, col }; g.scroller.focus();
      document.querySelectorAll('.sm-toast').forEach((x) => x.remove());
      const took = __paste(text, { on: g.scroller }); await new Promise((r) => setTimeout(r, 120));
      return { took, toast: __toast(), dialogs: __dialogs(), t: __table(t).columns.map((c) => [c[0], c[1], c[4]]) }; })'''
    await page.ev('''(() => { const t = new SM.Table({ name: 'Small', columns: [{ name: 'a', dataType: 'numeric', values: [1, 2, 3] }, { name: 'b', dataType: 'character', values: ['x', 'y', 'z'] }] }); SM.app.addTable(t); })()''')
    r = await page.ev(f'({PASTE_IN})({json.dumps("p" + chr(9) + "1,5" + chr(9) + "u" + chr(10) + "q" + chr(9) + "NA" + chr(9) + chr(10) + "r" + chr(9) + "7" + chr(9) + "w")}, 0, 1)')
    check('cells that reach two columns past the last make two: numbers (a decimal comma, NA missing) numeric, anything else text',
          r, {'took': True, 'toast': 'Pasted 3 × 3 cells at row 1 (2 columns added)', 'dialogs': 0,
              't': [['a', 'numeric', [1, 2, 3]], ['b', 'character', ['p', 'q', 'r']], ['Column 3', 'numeric', [1.5, None, 7]], ['Column 4', 'character', ['u', None, 'w']]]})
    r = await page.ev('(() => { SM.app.undo(); const t = SM.app.current; return [__table(t).columns.map((c) => [c[0], c[4]]), SM.app.menuItems("Edit").find((i) => /^Redo/.test(i.label || "")).label]; })()')
    check('... and Edit > Undo takes the columns and the cells back in one step', r, [[['a', [1, 2, 3]], ['b', ['x', 'y', 'z']]], 'Redo Paste'])
    r = await page.ev(f'({PASTE_IN})({json.dumps("8" + chr(9) + "k" + chr(10) + "9" + chr(9) + "l")}, 1, 0)')
    check('cells that fit add none', r, {'took': True, 'toast': 'Pasted 2 × 2 cells at row 2', 'dialogs': 0, 't': [['a', 'numeric', [1, 8, 9]], ['b', 'character', ['x', 'k', 'l']]]})
    r = await page.ev(f'({PASTE_IN})({json.dumps("m" + chr(9) + "1" + chr(10) + "n" + chr(9) + "2" + chr(9) + "extra")}, 2, 1)')
    check('rows and columns are added together, a short line leaving its last cell missing',
          r, {'took': True, 'toast': 'Pasted 2 × 3 cells at row 3 (2 columns added)', 'dialogs': 0,
              't': [['a', 'numeric', [1, 8, 9, None]], ['b', 'character', ['x', 'k', 'm', 'n']], ['Column 3', 'numeric', [None, None, 1, 2]], ['Column 4', 'character', [None, None, None, 'extra']]]})
    r = await page.ev('(() => { SM.app.undo(); const t = SM.app.current; return [t.nrows, __table(t).columns.map((c) => [c[0], c[4]])]; })()')
    check('... one step of Undo again', r, [3, [['a', [1, 8, 9]], ['b', ['x', 'k', 'l']]]])
    check('no script errors, nothing on the console', (page.errors, page.console), ([], []))
    await page.close()

    # ---- a phone, in the dark theme ---------------------------------------------------------------------------------------------
    page = await open_page(BASE + '/smui.html', width=390, height=844, dark=True)
    await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True}, session=page.sid)
    await started(page)
    await page.ev(f'SM.paste.open(SM.app, {json.dumps(wide)})')
    await asyncio.sleep(0.5)
    r = await page.ev('''(() => { const d = document.querySelector('.sm-paste-dialog'), b = d.getBoundingClientRect(), box = d.querySelector('.sm-paste-text'), pv = d.querySelector('.sm-paste-preview');
      const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
      const bg = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\\(.*, 0\\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
      const contrast = (e) => { const a = lum(getComputedStyle(e).color), z = lum(bg(e)); return Math.round(((Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05)) * 10) / 10; };
      const says = d.querySelector('.sm-paste-says'); says.classList.add('is-error'); const err = contrast(says); says.classList.remove('is-error');
      return { whole: [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)], font: parseFloat(getComputedStyle(box).fontSize) >= 16, page: document.documentElement.scrollWidth <= innerWidth,
        table: ((t) => t.scrollWidth > t.clientWidth && t.getBoundingClientRect().right <= innerWidth + 0.5 && pv.scrollWidth <= pv.clientWidth)(pv.querySelector('table')), foot: d.querySelector('.sm-dialog-foot').getBoundingClientRect().bottom <= innerHeight + 0.5,
        low: [says, d.querySelector('.sm-paste-kind'), d.querySelector('.sm-paste-preview td'), box].map(contrast).filter((c) => c < 4.5), err: err >= 4.5 }; })()''')
    check('a phone in the dark theme: the dialog is the whole screen, its box is typed in without the page zooming (16 px), the wide table scrolls in its own frame, the buttons are in sight, the texts are clear of their ground',
          r, {'whole': [0, 0, 390, 844], 'font': True, 'page': True, 'table': True, 'foot': True, 'low': [], 'err': True})
    await shot(page, 'paste-02-phone-dark.png')
    check('no script errors, nothing on the console (a phone)', (page.errors, page.console), ([], []))
    await page.close()


asyncio.run(main())
sys.exit(check.done())

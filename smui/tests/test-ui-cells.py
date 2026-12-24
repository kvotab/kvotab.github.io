#!/usr/bin/env python3
"""smui.html in a real browser: the cells of the data grid, worked with real mouse and key events (smui-grid.js, smui-cells.js).

A double click on a cell opens its editor and one on a heading Column
Info; Enter, Tab and Escape in the editor; a text that is no number leaves
a cell of numbers as it was; a column with nothing in it becomes what is
typed first; ctrl/⌘+Enter puts what is typed in the whole block. A drag, a
click with shift and the arrows with shift select a block of cells, and
the line above the grid says what it comes to; a drag past the edge scrolls
on; ctrl/⌘ with the arrows, Home, End, Page Up and Page Down. The square at
the block's corner fills down, by a drag and by a double click; ctrl/⌘+D.
Copy, cut and paste, by the keys and by the menus: whole numbers with a
plain minus sign, the names of the columns with whole rows and columns, one
cell into a block, cells past the table's edges, a table into an empty one;
Delete; Edit > Undo after each. The line of a new row, + Row, and Tab past
the last cell. Row numbers and headings selected by a drag. A cell's right
click inside a block and outside one, and by the keyboard. The columns'
widths: by their contents, set at a heading's edge, for several columns,
fitted by a double click, Cols > Column Width, kept in a saved table and
in the work of a visit. Only the columns in view are drawn. A table of two
million rows, taller than a browser lays out: its end, the bar's middle, the
wheel's steps exact to the pixel, a cell and a block there. What a screen
reader is told of the cell with the cursor. The cursor when rows and columns
go. The (i); a phone; the dark theme.

What is done to the cells, without the page, is in test-cells.js.

Start a server on the repository root and headless Chrome (the recipe is in
../../rb/tests/README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults 8791, 9291),
then

    python3 smui/tests/test-ui-cells.py

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every
check passes.
"""
import asyncio
import os
import sys

from cdp import BASE, ENGINE, Checks, Hand, open_page

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()
CTRL, META, SHIFT = 2, 4, 8

HELPERS = r'''
window.G = () => SM.app.grid;
window.T = () => SM.app.current;
window.__s = (ms) => new Promise((r) => setTimeout(r, ms));
window.__mid = (e, dx = 0.5, dy = 0.5) => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width * dx, r.top + r.height * dy]; };
// the middle of a cell, a row number, a heading, a heading's edge, the square that fills
window.__at = (row, col) => __mid(G().rows.querySelector(row >= T().nrows ? `.sm-newrow .sm-cell[data-c="${col}"]` : `.sm-grow[data-row="${row}"] .sm-cell[data-c="${col}"]`));
window.__num = (row) => __mid(G().rows.querySelector(`.sm-grow[data-row="${row}"] .sm-rhead`));
window.__head = (col) => __mid(G().head.querySelector(`.sm-hcell[data-col="${col}"]`), 0.4);
window.__edge = (col) => __mid(G().head.querySelector(`.sm-hcell[data-col="${col}"] .sm-resizer`));
window.__grip = () => (G().blockEl.hidden || G().handle.hidden ? null : __mid(G().handle));
// what is selected, and what the line above the grid says
window.__sel = () => { const g = G(), b = g.block; return { cursor: [g.cursor.row, g.cursor.col], block: b && [b.r0, b.c0, b.r1, b.c1], kind: g.kind, edit: g.editing ? g.editing.input.value : null, focus: g.scroller.contains(document.activeElement) }; };
window.__says = () => G().cellRef.textContent;
window.__toast = () => { const t = [...document.querySelectorAll('.sm-toast')].pop(); return t ? t.textContent : null; };
window.__col = (name) => [...T().col(name).values].map((v) => (Number.isNaN(v) ? null : v));
window.__until = async (f, ms) => { const end = performance.now() + ms; while (!f() && performance.now() < end) await __s(50); return !!f(); };
window.__clip = (kind, text = null) => { const dt = new DataTransfer(); if (text != null) dt.setData('text/plain', text); G().scroller.dispatchEvent(new ClipboardEvent(kind, { clipboardData: dt, bubbles: true, cancelable: true })); return dt.getData('text/plain'); };
window.__menu = () => [...document.querySelectorAll('.sm-menu')].map((m) => [...m.querySelectorAll(':scope > button')].map((b) => b.querySelector('.sm-label').textContent + (b.disabled ? ' (off)' : '')));
window.__choose = async (...path) => { for (const label of path) { const m = [...document.querySelectorAll('.sm-menu')].pop(); const b = [...m.querySelectorAll(':scope > button')].find((x) => x.querySelector('.sm-label').textContent === label); if (!b || b.disabled) return false; b.click(); await __s(60); } return true; };
window.__bar = async (name, ...path) => { [...document.querySelectorAll('.sm-menubar > button, .sm-menubar button')].find((b) => b.textContent === name).click(); await __s(80); return __choose(...path); };
window.__steps = () => SM.app.undoStack.map((u) => u.label);
// the rows in sight: the first and the last, whether they follow one another with their height between, whether they fill the view, and how far down it is
window.__view = () => { const g = G(), s = g.scroller.getBoundingClientRect(), hh = g.headH, room = g.scroller.clientHeight - hh;
  const seen = [...g.rows.querySelectorAll('.sm-grow, .sm-newrow')].map((r) => [r.dataset.row == null ? T().nrows : +r.dataset.row, r.getBoundingClientRect().top - s.top - hh]).filter(([, y]) => y > -21.5 && y < room - 0.5), z = seen[seen.length - 1];
  return { first: seen[0][0] + 1, last: z[0] + 1, whole: seen.every(([i, y], k) => !k || (i === seen[k - 1][0] + 1 && Math.abs(y - seen[k - 1][1] - 22) < 0.6)) && seen[0][1] < 0.6 && z[1] + 22 > room - 0.6, px: Math.round(seen[0][0] * 22 - seen[0][1]) }; };
// the cell with the cursor: what it holds, whether all of it is in sight, and what a screen reader is told of it
window.__here = () => { const g = G(), c = g.rows.querySelector('.is-cursor'); if (!c) return null; const a = c.getBoundingClientRect(), s = g.scroller.getBoundingClientRect();
  return [c.textContent, a.top >= s.top + g.headH - 0.6 && a.bottom <= s.top + g.scroller.clientHeight + 0.6, g.scroller.getAttribute('aria-activedescendant') === c.id, +c.closest('[role=row]').getAttribute('aria-rowindex'), +c.getAttribute('aria-colindex')]; };
window.__day = (y, m, d) => Date.UTC(y, m - 1, d);
window.__made = async () => {
  const t = new SM.Table({ name: 'Trial', columns: [
    { name: 'n', values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
    { name: 'x', values: [-4.5, 1 / 3, 7, NaN, 2.25, 0, 1e-7, 1234567.125, 3, 4, 5, 6] },
    { name: 'who', dataType: 'character', values: ['Anna', 'Bo', 'Cecilia', null, 'Eva', 'Fred', 'Gun', 'Hans', 'Ida', 'Jan', 'Kim', 'Lena'] },
    { name: 'day', values: [1, 8, 15, 22, 29, 36, 43, 50, 57, 64, 71, 78].map((d) => __day(2025, 1, d)), format: { kind: 'date' } },
    { name: 'twice', values: [] }] });
  SM.formula.apply(t, t.col('twice'), ':n * 2');
  SM.app.addTable(t);
  await __s(250);
  G().scroller.focus();
  return [t.nrows, t.columns.length];
};
'''


async def shot(page, name):
    if SHOTS:
        await page.shot(os.path.join(SHOTS, name))


async def started(page):
    for _ in range(300):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.grid && SM.formula)'):
            break
        await asyncio.sleep(0.2)
    await page.ev(HELPERS)


async def main():
    page = await open_page(BASE + '/smui.html')
    await started(page)
    hand = Hand(page)
    ev = page.ev
    at = lambda row, col: ev(f'__at({row}, {col})')
    sel = lambda: ev('__sel()')
    says = lambda: ev('__says()')
    col = lambda name: ev(f'__col("{name}")')
    undo = lambda: hand.key('z', META, code='KeyZ')
    check('the table of the test', await ev('__made()'), [12, 5])

    # ---- a cell, its editor ------------------------------------------------------------------------------------
    await hand.click(await at(1, 0))
    check('a click takes the cursor to the cell, and the line above says what it holds', [await sel(), await says()],
          [{'cursor': [1, 0], 'block': [1, 0, 1, 0], 'kind': 'cells', 'edit': None, 'focus': True}, 'row 2, n: 2'])
    await hand.click(await at(1, 1), n=2)
    check('a double click opens the editor, with the whole number', (await sel())['edit'], '0.3333333333333333')
    await hand.key('a', META, 'selectAll')
    await hand.type('2,5')
    await hand.key('Enter')
    check('typed with a decimal comma, Enter: stored, and the cursor goes down, to a cell and not into an editor', [(await col('x'))[:3], await sel(), await says()],
          [[-4.5, 2.5, 7], {'cursor': [2, 1], 'block': [2, 1, 2, 1], 'kind': 'cells', 'edit': None, 'focus': True}, 'row 3, x: 7'])
    await hand.type('8')
    check('a key typed on a cell replaces it', (await sel())['edit'], '8')
    await hand.key('Escape')
    check('Escape leaves the cell as it was, and the keyboard in the grid', [(await col('x'))[2], await sel()], [7, {'cursor': [2, 1], 'block': [2, 1, 2, 1], 'kind': 'cells', 'edit': None, 'focus': True}])
    await hand.type('9')
    await hand.key('Tab')
    check('Tab stores and goes right', [(await col('x'))[2], (await sel())['cursor']], [9, [2, 2]])
    await hand.key('Tab', SHIFT)
    check('shift+Tab goes left', (await sel())['cursor'], [2, 1])
    await hand.type('9')
    await hand.key('ArrowRight')
    check('the right arrow, after a typed text, stores it and goes on', [(await col('x'))[2], await sel()], [9, {'cursor': [2, 2], 'block': [2, 2, 2, 2], 'kind': 'cells', 'edit': None, 'focus': True}])
    await hand.click(await at(2, 1), n=2)
    await hand.key('ArrowLeft')
    check('... and in an opened editor it moves in the text', (await sel())['edit'], '9')
    await hand.key('Escape')
    await hand.type('much')
    await hand.key('Enter')
    check('a text that is no number: the cell stays as it was, and that is said', [(await col('x'))[2], '“much” is no number, and x holds numbers' in (await ev('__toast()') or ''), await ev('__steps()')], [9, True, ['Edit Cell', 'Edit Cell']])
    await hand.click(await at(0, 3), n=2)
    await hand.key('a', META, 'selectAll')
    await hand.type('01/02/2025')
    await hand.key('Enter')
    check('a date that can be read in two ways is not taken', [(await col('day'))[0], 'no date that can be read in one way only' in (await ev('__toast()') or '')], [await ev('__day(2025, 1, 1)'), True])
    await hand.click(await at(0, 3), n=2)
    await hand.key('a', META, 'selectAll')
    await hand.type('31 dec 2024')
    await hand.key('Enter')
    check('... one that cannot is', (await col('day'))[0], await ev('__day(2024, 12, 31)'))
    await hand.click(await at(0, 4), n=2)
    check('a formula column\'s cell is not edited', [(await sel())['edit'], 'formula column' in (await ev('__toast()') or '')], [None, True])
    await undo()
    await undo()
    await undo()
    check('three steps of Undo: all as it was', [(await col('x'))[:3], (await col('day'))[0] == await ev('__day(2025, 1, 1)')], [[-4.5, 1 / 3, 7], True])
    await hand.click(await at(4, 2), n=2)
    await hand.click(await at(6, 0))
    check('an editor left open and unchanged changes nothing', [(await col('who'))[4], await ev('__steps()'), (await sel())['edit']], ['Eva', [], None])
    await hand.click(await ev('__head(1)'), n=2)
    await ev('__s(150)')
    check('a double click on a heading opens Column Info', await ev("[...document.querySelectorAll('.sm-dialog h2')].map((h) => h.textContent)"), ['Column Info: x'])
    await hand.key('Escape')
    await ev('__s(100)')

    # ---- a block ------------------------------------------------------------------------------------------------
    await hand.drag(await at(1, 0), await at(4, 1))
    check('a drag selects a block; the line above adds it up', [await sel(), await says()],
          [{'cursor': [1, 0], 'block': [1, 0, 4, 1], 'kind': 'cells', 'edit': None, 'focus': True}, '4 rows × 2 columns: N 7, 1 missing, mean 3.36905, sum 23.5833, min 0.333333, max 7'])
    check('... framed, its headings and row numbers marked, its cells said to be selected', await ev('''(() => { const g = G(), b = g.blockEl.getBoundingClientRect(), a = g.rows.querySelector('.sm-grow[data-row="1"] .sm-cell[data-c="0"]').getBoundingClientRect(), z = g.rows.querySelector('.sm-grow[data-row="4"] .sm-cell[data-c="1"]').getBoundingClientRect();
      return [Math.abs(b.left - a.left) < 1.5 && Math.abs(b.top - a.top) < 1.5 && Math.abs(b.right - z.right) < 1.5 && Math.abs(b.bottom - z.bottom) < 2, g.rows.querySelectorAll('.sm-cell[aria-selected]').length, [...g.head.querySelectorAll('.is-at .sm-hname')].map((h) => h.textContent), [...g.rows.querySelectorAll('.sm-rhead.is-at .sm-rnum')].map((r) => r.textContent)]; })()'''), [True, 8, ['n', 'x'], ['2', '3', '4', '5']])
    await shot(page, 'cells-01-block.png')
    await hand.click(await at(6, 2), SHIFT)
    check('a click with shift moves its other corner', [(await sel())['block'], await says()], [[1, 0, 6, 2], '6 rows × 3 columns: N 16, 2 missing'])
    await hand.key('Escape')
    check('Escape: the cell alone', (await sel())['block'], [1, 0, 1, 0])
    for _ in range(3):
        await hand.key('ArrowDown', SHIFT)
    await hand.key('ArrowRight', SHIFT)
    check('the arrows with shift', (await sel())['block'], [1, 0, 4, 1])
    await hand.key('ArrowDown', SHIFT | META)
    check('... with ctrl/⌘ to the edge of the table', (await sel())['block'], [1, 0, 11, 1])
    await hand.key('ArrowRight')
    check('an arrow alone: from the cursor, the block gone', (await sel())['block'], [1, 1, 1, 1])
    await hand.key('End')
    r = [(await sel())['cursor']]
    await hand.key('Home')
    r.append((await sel())['cursor'])
    await hand.key('End', CTRL)
    r.append((await sel())['cursor'])
    await hand.key('Home', CTRL)
    r.append((await sel())['cursor'])
    check('End and Home, and with ctrl the corners of the table', r, [[1, 4], [1, 0], [11, 4], [0, 0]])
    await hand.drag(await at(0, 3), await at(3, 3))
    check('dates: the first and the last', await says(), '4 rows × 1 column: N 4, from 2025-01-01 to 2025-01-22')
    await hand.key(' ', SHIFT, code='Space')
    check('shift+space: the rows of the block', [await ev('T().selectedRows()'), (await sel())['kind']], [[0, 1, 2, 3], 'rows'])
    await hand.key('Escape')
    await ev('T().select([])')

    # ---- fill --------------------------------------------------------------------------------------------------------
    await ev("(() => { for (const c of ['n', 'who']) for (let r = 2; r < 12; r++) T().setCell(r, c, null); })()")
    await hand.click(await at(0, 0))
    await hand.click(await at(1, 0), SHIFT)
    grip = await ev('__grip()')
    await hand.drag(grip, await at(5, 0))
    check('the square dragged down: numbers go on', [(await col('n')), (await sel())['block'], await ev('__toast()'), (await ev('__steps()'))[-1:]], [[1, 2, 3, 4, 5, 6, None, None, None, None, None, None], [0, 0, 5, 0], 'Filled 4 cells, rows 3 to 6', ['Fill']])
    check('... and a formula follows', (await col('twice'))[:7], [2, 4, 6, 8, 10, 12, None])
    await hand.click(await at(0, 2))
    await hand.click(await at(1, 2), SHIFT)
    await hand.click(await ev('__grip()'), n=2)
    check('a double click on it fills to the last row: texts repeat', [(await col('who')), (await sel())['block']], [['Anna', 'Bo'] * 6, [0, 2, 11, 2]])
    check('at the last row there is nothing to fill: no square', await ev('__grip()'), None)
    await undo()
    check('Undo', (await col('who'))[:4], ['Anna', 'Bo', None, None])
    await hand.click(await at(0, 1))
    await hand.click(await at(2, 2), SHIFT)
    await hand.key('d', META, code='KeyD')
    check('ctrl/⌘+D: the first row of the block in its others', [(await col('x'))[:4], (await col('who'))[:4]], [[-4.5, -4.5, -4.5, None], ['Anna', 'Anna', 'Anna', None]])
    await hand.click(await at(3, 2))
    await hand.key('d', META, code='KeyD')
    check('... and a cell alone takes the one above it', (await col('who'))[:5], ['Anna', 'Anna', 'Anna', 'Anna', None])
    await undo()
    await undo()
    await hand.click(await at(0, 0))
    await hand.click(await at(2, 1), SHIFT)
    await hand.type('7')
    await hand.key('Enter', META)
    check('ctrl/⌘+Enter puts what is typed in the whole block', [(await col('n'))[:4], (await col('x'))[:3], await ev('__toast()'), (await sel())['block']], [[7, 7, 7, 4], [7, 7, 7], '6 cells filled', [0, 0, 2, 1]])
    await undo()
    check('... one step of Undo', [(await col('n'))[:3], (await col('x'))[:3]], [[1, 2, 3], [-4.5, 1 / 3, 7]])

    # ---- copy, cut, paste -----------------------------------------------------------------------------------------------
    await ev('__made()')
    await hand.drag(await at(0, 0), await at(3, 3))
    check('copied: whole numbers, a plain minus sign, dates, empty cells', await ev("__clip('copy')"), '1\t-4.5\tAnna\t2025-01-01\n2\t0.3333333333333333\tBo\t2025-01-08\n3\t7\tCecilia\t2025-01-15\n4\t\t\t2025-01-22')
    check('... and that is said', await ev('__toast()'), 'Copied 4 rows × 4 columns')
    await hand.click(await at(8, 0))
    await ev("__clip('paste', '1\\t-4.5\\tQ\\n2\\t1e-7\\tR')")
    check('pasted at the cursor, and selected', [(await col('n'))[7:], (await col('x'))[7:], (await col('who'))[7:], (await sel())['block'], await ev('__toast()')],
          [[8, 1, 2, 11, 12], [1234567.125, -4.5, 1e-7, 5, 6], ['Hans', 'Q', 'R', 'Kim', 'Lena'], [8, 0, 9, 2], 'Pasted 2 × 3 cells at row 9'])
    await undo()
    await hand.drag(await at(0, 0), await at(2, 1))
    await ev("__clip('paste', '5')")
    check('one cell into a block fills it', [(await col('n'))[:4], (await col('x'))[:3]], [[5, 5, 5, 4], [5, 5, 5]])
    await undo()
    await hand.click(await at(11, 2))
    await ev("__clip('paste', 'Mia\\t2026-01-01\\t\\tnew\\nNils\\t2026-01-02\\t\\told')")
    check('past the last row and column: a row and a column more, the formula left alone', [await ev('[T().nrows, T().columns.length]'), (await col('who'))[10:], (await col('twice'))[10:], (await col('Column 6'))[10:], await ev('__toast()')],
          [[13, 6], ['Kim', 'Mia', 'Nils'], [22, 24, None], [None, 'new', 'old'], 'Pasted 2 × 4 cells at row 12 (1 column added); 1 formula column left as it is'])
    await undo()
    check('... taken back in one step', await ev('[T().nrows, T().columns.length]'), [12, 5])
    await hand.click(await at(0, 1))
    await ev("__clip('paste', 'NA\\nmuch\\n3')")
    check('cells with no number are counted, a mark for missing is none of them', [(await col('x'))[:3], '1 cell with no number (much) is missing' in await ev('__toast()')], [[None, None, 3], True])
    await undo()
    await hand.click(await ev('__num(1)'))
    await hand.click(await ev('__num(3)'), SHIFT)
    await hand.click(await ev('__head(0)'))
    await hand.click(await ev('__head(2)'), META)
    check('rows and columns selected: their cells, with the names', await ev("__clip('copy')"), 'n\twho\n2\tBo\n3\tCecilia\n4\t')
    await ev('(() => { T().select([]); G().colSel.clear(); G().refresh(); })()')
    await hand.click(await ev('__head(1)'))
    check('a column\'s heading: all of it, and what it comes to', [await ev("__clip('copy').split('\\n').length"), await says()], [13, 'x: N 11, 1 missing, mean 112235.47, sum 1234590.21, min −4.5, max 1234567.13'])
    await ev('(() => { G().colSel.clear(); G().refresh(); })()')
    await hand.drag(await at(0, 1), await at(1, 2))
    check('cut: copied, and missing', [await ev("__clip('cut')"), (await col('x'))[:3], (await col('who'))[:3], await ev('__toast()'), (await ev('__steps()'))[-1:]], ['-4.5\tAnna\n0.3333333333333333\tBo', [None, None, 7], [None, None, 'Cecilia'], 'Cut 2 rows × 2 columns', ['Cut']])
    await undo()
    await hand.key('Delete')
    check('Delete clears the block, not only the cursor\'s cell', [(await col('x'))[:3], (await col('who'))[:3]], [[None, None, 7], [None, None, 'Cecilia']])
    await undo()
    check('... and Undo', [(await col('x'))[:2], (await col('who'))[:2]], [[-4.5, 1 / 3], ['Anna', 'Bo']])
    # the browser's own command, by the keys, and what it wrote read back by a paste
    await hand.drag(await at(0, 1), await at(1, 1))
    await hand.key('c', META, 'copy', 'KeyC', 67)
    await hand.click(await at(4, 1))
    await hand.key('v', META, 'paste', 'KeyV', 86)
    await ev('__s(60)')
    check('by the keys, through the browser\'s clipboard: to the last digit', (await col('x'))[4:7], [-4.5, 1 / 3, 1e-7])
    await undo()

    # ---- the Edit menu ----------------------------------------------------------------------------------------------------
    await hand.drag(await at(0, 0), await at(1, 1))
    r = await ev('__bar("Edit", "Copy with Column Names")')
    await ev('__s(150)')
    check('Edit > Copy with Column Names, from a block', [r, await ev('__toast()'), (await sel())['focus']], [True, 'Copied 2 rows × 2 columns, with the column names', True])
    await hand.click(await at(5, 0))
    await hand.key('v', META, 'paste', 'KeyV', 86)
    await ev('__s(60)')
    check('... pasted into the same columns the names are left out', [(await col('n'))[4:8], (await col('x'))[5:7], 'the names of the columns, is left out' in await ev('__toast()')], [[5, 1, 2, 8], [-4.5, 1 / 3], True])
    await undo()
    check('Edit > Paste says what to press, and where it goes', [await ev('__bar("Edit", "Paste")'), await ev('__toast()')], [True, 'Press ctrl/⌘+V: the copied cells go in at row 6 of n'])
    await hand.drag(await at(0, 0), await at(1, 0))
    r = await ev('__bar("Edit", "Clear Cells")')
    check('Edit > Clear Cells', [r, (await col('n'))[:3]], [True, [None, None, 3]])
    await undo()
    await ev('__bar("Edit", "Cut")')
    await ev('__s(150)')
    check('Edit > Cut', [(await col('n'))[:3], (await ev('__toast()'))[:12]], [[None, None, 3], 'Cut 2 rows ×'])
    await undo()
    await ev('__bar("Edit", "Fill Down")')
    check('Edit > Fill Down', (await col('n'))[:3], [1, 1, 3])
    await undo()
    await ev("SM.app.showTab(SM.app.homeTab)")
    await ev('__bar("Edit")')
    check('with Home in front nothing is cut or cleared unseen; Copy and Paste bring the table there', [x for x in (await ev('__menu()'))[0] if x.split(' (')[0] in ('Cut', 'Copy', 'Paste', 'Clear Cells', 'Fill Down')], ['Cut (off)', 'Copy', 'Paste', 'Clear Cells (off)', 'Fill Down (off)'])
    await ev('SM.app.showTab(SM.app.tabOf(T()))')
    await ev("(async () => { SM.ui.closeMenus && SM.ui.closeMenus(0); document.body.click(); await __s(100); })()")

    # ---- a new row -----------------------------------------------------------------------------------------------------------
    await hand.click(await at(12, 0))
    check('the line under the last row is a new row, and is none yet', [await says(), await ev('T().nrows'), (await sel())['block']], ['a new row, n', 12, None])
    await hand.type('13')
    await hand.key('Tab')
    check('typed in: the row is there, and Tab stays in it', [await ev('T().nrows'), (await col('n'))[11:], (await sel())['cursor'], (await ev('__steps()'))[-1:]], [13, [12, 13], [12, 1], ['Add Row']])
    await undo()
    check('Undo takes the row away', [await ev('T().nrows'), (await sel())['cursor'][0] <= 12], [12, True])
    await hand.click(await at(11, 4))
    await hand.key('Tab')
    check('Tab after the last cell goes to the new row', (await sel())['cursor'], [12, 0])
    await hand.type('14')
    await hand.key('Enter')
    check('Enter there: the next new row', [await ev('T().nrows'), (await sel())['cursor']], [13, [13, 0]])
    await undo()
    await ev("[...document.querySelectorAll('.sm-gridbar .sm-btn')].filter((b) => b.offsetParent && b.textContent === '+ Row')[0].click()")
    check('+ Row opens the new row\'s first cell', [(await sel())['cursor'], (await sel())['edit'], await ev('T().nrows')], [[12, 0], '', 12])
    await hand.key('Escape')
    await hand.key('ArrowUp')
    check('back up into the table', (await sel())['cursor'], [11, 0])
    await hand.key('ArrowDown', META)
    check('ctrl/⌘+down stops at the last row', (await sel())['cursor'], [11, 0])

    # ---- row numbers and headings ---------------------------------------------------------------------------------------------
    await hand.drag(await ev('__num(2)'), await ev('__num(5)'))
    check('a drag down the row numbers selects the rows', [await ev('T().selectedRows()'), (await sel())['kind']], [[2, 3, 4, 5], 'rows'])
    await hand.key('Delete')
    check('Delete clears the selected rows\' cells, and says how rows go away', [(await col('n'))[1:7], await ev('T().nrows'), 'Rows > Delete Selected Rows' in await ev('__toast()')], [[2, None, None, None, None, 7], 12, True])
    await undo()
    await ev('T().select([])')
    await hand.drag(await ev('__head(0)'), await ev('__head(2)'))
    check('a drag along the headings selects the columns', [await ev('G().selectedColumns().map((c) => c.name)'), await says()], [['n', 'x', 'who'], '3 columns: N 34, 2 missing'])
    await hand.click(await ev('__head(1)'))
    await ev('(() => { G().colSel.clear(); G().refresh(); })()')

    # ---- the right click ---------------------------------------------------------------------------------------------------------
    await hand.drag(await at(1, 0), await at(3, 1))
    await hand.click(await at(2, 1), button='right')
    await ev('__s(60)')
    m = (await ev('__menu()'))[0]
    check('a right click inside the block keeps it', [(await sel())['block'], m[:6]], [[1, 0, 3, 1], ['Cut', 'Copy', 'Copy with Column Names', 'Clear Cells', 'Fill', 'Select Rows with 7']])
    check('... Fill for the block', [await ev('__choose("Fill", "Fill to End of Table")'), (await col('n'))], [True, [1, 2, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4]])
    await undo()
    await hand.click(await at(8, 2), button='right')
    await ev('__s(60)')
    check('outside it: the cell', [(await sel())['block'], (await ev('__menu()'))[0][3], (await ev('__menu()'))[0][5]], [[8, 2, 8, 2], 'Clear Cell', 'Select Rows with Ida'])
    check('... and Clear Cell gives the keyboard back to the grid', [await ev('__choose("Clear Cell")'), (await col('who'))[8], (await sel())['focus']], [True, None, True])
    await undo()
    await ev('T().select([])')
    await hand.click(await at(3, 0))
    await ev("G().scroller.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 0, clientX: 0, clientY: 0 }))")
    await ev('__s(60)')
    check('the keyboard\'s menu key: the cell with the cursor', [(await ev('__menu()'))[0][5], (await sel())['cursor']], ['Select Rows with 4', [3, 0]])
    await hand.key('Escape')
    check('... Escape shuts it, back to the grid', [await ev("document.querySelectorAll('.sm-menu').length"), (await sel())['focus']], [0, True])
    await ev('T().select([])')

    # ---- out of the grid ------------------------------------------------------------------------------------------------------------
    await hand.click(await at(0, 0))
    await hand.key('Escape')
    await hand.key('Tab')
    check('Escape, then Tab, leaves the grid', (await sel())['focus'], False)

    # ---- widths ----------------------------------------------------------------------------------------------------------------------------
    await ev('''(async () => { const long = 'a much longer text than any other cell of this column has to show, twice as long as the widest'; const t = new SM.Table({ name: 'Wide', columns: [
      { name: 'n', values: [1, 2, 3] }, { name: 'longer than its numbers', values: [1, 2, 3] }, { name: 'text', dataType: 'character', values: ['a', long, 'c'] }, { name: 'z', values: [1, 2, 3] }] }); SM.app.addTable(t); await __s(250); G().scroller.focus(); })()''')
    r = await ev('''(() => { const g = G(), w = [0, 1, 2, 3].map((j) => g.x[j + 1] - g.x[j]); const nm = g.head.querySelector('.sm-hcell[data-col="1"] .sm-hname'); return { least: w[0], name: nm.scrollWidth <= nm.clientWidth, most: w[2], same: w[3] === w[0], title: g.head.querySelector('.sm-hcell[data-col="0"]').title }; })()''')
    check('widths by the contents: the least, a whole name, the most', r, {'least': 72, 'name': True, 'most': 240, 'same': True, 'title': ''})
    e = await ev('__edge(2)')
    await hand.click(e, n=2)
    r = await ev('''(() => { const c = G().rows.querySelector('.sm-grow[data-row="1"] .sm-cell[data-c="2"]'); return [c.scrollWidth <= c.clientWidth, T().columns[2].width > 400 && T().columns[2].width < 700]; })()''')
    check('a double click on a heading\'s edge fits the widest cell', r, [True, True])
    e = await ev('__edge(0)')
    await hand.drag(e, [e[0] + 60, e[1]])
    check('the edge dragged: the width follows, and nothing is selected by it', [await ev('[T().columns[0].width, G().x[1]]'), await ev('G().selectedColumns().length')], [[132, 132], 0])
    await hand.click(await ev('__head(0)'))
    await hand.click(await ev('__head(3)'), SHIFT)
    e = await ev('__edge(1)')
    await hand.drag(e, [e[0] - 20, e[1]])
    check('the edge of a selected heading: all that are selected', await ev('new Set(T().columns.map((c) => c.width)).size'), 1)
    check('... kept when a table is saved, and opened again', await ev('''(() => { const w = T().columns.map((c) => c.width); const u = SM.Table.fromJSON(JSON.parse(JSON.stringify(T().toJSON()))); return JSON.stringify(u.columns.map((c) => c.width)) === JSON.stringify(w) && w[0] > 100; })()'''), True)
    check('Cols > Column Width > Automatic', [await ev('__bar("Cols", "Column Width", "Automatic")'), await ev('[T().columns.map((c) => c.width), G().x[1]]')], [True, [[None] * 4, 72]])
    check('Cols > Column Width > Fit to Contents', [await ev('__bar("Cols", "Column Width", "Fit to Contents")'), await ev('T().columns[0].width < 72 && T().columns[2].width > 400')], [True, True])
    await ev('(() => { G().autoWidth(); G().colSel.clear(); G().refresh(); })()')
    await hand.click(await at(0, 3), n=2)
    await hand.key('a', META, 'selectAll')
    await hand.type('-1234.56789012')
    await hand.key('Enter')
    r = await ev('''(() => { const c = G().rows.querySelector('.sm-grow[data-row="0"] .sm-cell[data-c="3"]'); return [G().x[4] - G().x[3] > 72, c.scrollWidth <= c.clientWidth]; })()''')
    check('a wider number typed widens its column', r, [True, True])

    # ---- many columns, many rows ---------------------------------------------------------------------------------------------------------------
    await ev('''(async () => { const t = new SM.Table({ name: 'Spectra', columns: Array.from({ length: 900 }, (_, j) => ({ name: `w${j}`, values: Array.from({ length: 400 }, (_2, i) => i * 1000 + j) })) }); SM.app.addTable(t); await __s(300); G().scroller.focus(); })()''')
    check('only the columns in view are drawn', await ev("(() => { const g = G(); return [g.head.querySelectorAll('.sm-hcell').length < 30, g.rows.querySelectorAll('.sm-grow:first-child .sm-cell').length < 30, g.inner.offsetWidth > 60000]; })()"), [True, True, True])
    await hand.key('End')
    await ev('__s(80)')
    r = await ev('''(() => { const g = G(), c = g.rows.querySelector('.is-cursor'), h = g.head.querySelector('.sm-hcell[data-col="899"]'); const a = c.getBoundingClientRect(), b = h.getBoundingClientRect(), s = g.scroller.getBoundingClientRect(); return [c.textContent, h.querySelector('.sm-hname').textContent, Math.abs(a.left - b.left) < 1, a.right <= s.right + 0.5]; })()''')
    check('End: the last column in sight, under its heading', r, ['899', 'w899', True, True])
    await hand.key('Home')
    await ev('__s(80)')
    a = await at(3, 1)
    box = await ev('(() => { const r = G().scroller.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()')
    await hand.drag(a, [box[2] - 40, box[3] + 30], stay=0.7)
    r = await sel()
    check('a drag past the lower edge scrolls on and selects on', [r['cursor'], r['block'][2] > 45, await ev('G().scroller.scrollTop > 200')], [[3, 1], True, True])
    await hand.key('PageUp')
    r = [(await sel())['cursor'][0]]
    await hand.key('PageDown')
    r.append((await sel())['cursor'][0])
    await hand.key('PageDown', SHIFT)
    b = (await sel())['block']
    check('Page Up, Page Down, and with shift', [r[0], r[1] > 20, b[0] == r[1] and b[2] > b[0] + 20], [0, True, True])
    work = await ev('(() => { const g = G(); let n = 0; const make = document.createElement; document.createElement = function (...a) { n++; return make.apply(this, a); }; try { g._render(); } finally { document.createElement = make; } return n; })()')
    check('a drawing makes the elements of what is in view, not of 900 columns', work < 1500, True)

    # ---- more rows than a browser lays out -------------------------------------------------------------------------------------------------------
    await ev('''(async () => { const n = 2000000, a = new Array(n), b = new Array(n); for (let i = 0; i < n; i++) { a[i] = i + 1; b[i] = (i % 7) + 0.5; }
      SM.app.addTable(new SM.Table({ name: 'Signal', columns: [{ name: 'sample', dataType: 'numeric', values: a }, { name: 'volt', dataType: 'numeric', values: b }] })); await __s(300); G().scroller.focus(); })()''')
    await hand.key('End', META)
    await ev('__s(120)')
    r = [await ev('__here().slice(0, 2)'), await ev('__view()')]
    await hand.key('ArrowDown')
    await ev('__s(80)')
    check('two million rows: ctrl/⌘+End goes to the last of them, which stands where the rows before it leave it, and a step further is the line of a new row',
          [r[0], [r[1][k] for k in ('last', 'whole')], await ev('[__view().last, __view().whole, __here()[1]]')], [['1.5', True], [2000000, True], [2000001, True, True]])
    await ev('G().scroller.scrollTop = (G().scroller.scrollHeight - G().scroller.clientHeight) / 2')
    await ev('__s(120)')
    a = await ev('__view()')
    check('the scroll bar at its middle: the middle of the table, no row left out', [abs(a['first'] - 1000000) < 200, a['whole']], [True, True])
    STEPS = '''(async (by, n) => { for (let k = 0; k < n; k++) { G().scroller.dispatchEvent(new WheelEvent('wheel', { deltaY: by })); G().scroller.scrollBy(0, by); await new Promise((r) => requestAnimationFrame(r)); } await __s(120); return __view(); })'''
    b = await ev(f'({STEPS})(120, 10)')
    c = await ev(f'({STEPS})(3000, 90)')
    d = await ev(f'({STEPS})(-3000, 90)')
    check('moved on in steps, as by the wheel, the view goes by the rows it passes, however far, and comes back to the pixel', [b['px'] - a['px'], c['px'] - b['px'], d['px'] - b['px'], b['whole'] and c['whole'] and d['whole']], [1200, 270000, 0, True])
    if ENGINE == 'chrome':
        x, y = await at(d['first'] + 4, 0)
        for _ in range(3):
            await page.call('Input.dispatchMouseEvent', {'type': 'mouseWheel', 'x': x, 'y': y, 'deltaX': 0, 'deltaY': 6000}, session=page.sid)
        await ev('__s(500)')
        e = await ev('__view()')
        check('... and with the wheel itself, turned fast', [e['px'] - d['px'], e['whole']], [18000, True])
    k = (await ev('__view()'))['first'] + 6
    k += 1 - k % 2                                  # (an odd number of rows from there on: their sum is no whole number)
    await hand.click(await at(k, 0))
    r = [(await sel())['cursor'], await says()]
    await hand.type('7')
    r.append(await ev("(() => { const i = G().editing.input.getBoundingClientRect(), c = G().rows.querySelector('.is-cursor').getBoundingClientRect(); return Math.abs(i.top - c.top) < 1 && Math.abs(i.left - c.left) < 1; })()"))
    await hand.key('Escape')
    check('a cell pressed there is the one under the pointer, and its editor lies over it', r, [[k, 0], f'row {k + 1}, sample: {k + 1}', True])
    await hand.key('End', META | SHIFT)
    await ev('__until(() => !/…$/.test(__says()), 8000)')
    r = await ev('''(() => { const g = G(), b = g.blockEl.getBoundingClientRect(), s = g.scroller.getBoundingClientRect(), z = g.rows.querySelector('.sm-grow[data-row="1999999"]').getBoundingClientRect(); return [g.block.r1, b.top <= s.top + g.headH + 1, Math.abs(b.bottom - z.bottom) < 2]; })()''')
    total = sum(range(k + 1, 2000001)) + sum((i % 7) + 0.5 for i in range(k, 2000000))
    check('a block from there to the end: its frame around the rows in sight, and its sum written whole', [r, f', sum {total:.2f}, ' in await says()], [[1999999, True, True], True])
    r = await ev('''(async () => { const g = G(), out = []; g.selectBlock(0, 0, 1999999, 0);
      for (const to of [g.scroller.scrollHeight, g.scroller.scrollHeight / 2, 0]) { g.scroller.scrollTop = to; await __s(100); const b = g.blockEl.getBoundingClientRect(), s = g.scroller.getBoundingClientRect(), v = __view();
        out.push(b.top <= s.top + g.headH + 1 && b.bottom >= Math.min(s.bottom - 1, g.rows.lastChild.getBoundingClientRect().top - 1) && v.whole); }
      return out; })()''')
    check('... and one of all the rows, at the end, in the middle and at the beginning', r, [True, True, True])
    r = [await ev("(async () => { G().scroller.scrollTop = 0; await __s(120); return [__view().px, __view().whole]; })()")]
    await ev("(async () => { G().scroller.scrollTop = 700000; await __s(120); })()")
    r.append((await ev('__view()'))['first'] > 40000)
    r.append(await ev('''(async () => { let n = 0; while (G().scroller.scrollTop > 0 && n++ < 2000) { G().scroller.dispatchEvent(new WheelEvent('wheel')); G().scroller.scrollBy(0, -3500); await new Promise((r) => requestAnimationFrame(r)); } await __s(80); return [__view().px, __view().whole]; })()'''))
    check('the first row is reached, by the bar and in steps from where the bar was let go', r, [[0, True], True, [0, True]])
    await ev('G().goTo(1234567, 1)')
    await ev('__s(100)')
    a = await ev('__view()')
    await ev('(async () => { const tab = SM.app.tabOf(T()); SM.app.showTab(SM.app.homeTab); await __s(120); SM.app.showTab(tab); await __s(150); })()')
    check('another tab shown, and this one again: the view is where it was', [(await ev('__view()'))['px'] - a['px'], await ev('__here()')], [0, ['5.5', True, True, 1234569, 3]])
    if ENGINE == 'chrome':      # (its protocol has no zoom: the page is told of one)
        r = await ev('''(async () => { const g = G(), a = __view(), h = g.inner.offsetHeight; Object.defineProperty(window, 'devicePixelRatio', { value: 6, configurable: true }); g._render(); await __s(80); const b = __view(), h2 = g.inner.offsetHeight;
          delete window.devicePixelRatio; g._render(); await __s(80); const c = __view(); return [h, h2, b.px - a.px, b.whole, g.inner.offsetHeight === h, c.px - a.px]; })()''')
        check('zoomed in, where a browser lays out less: less height, and the view stays', r, [8000026, 5000026, 0, True, True, 0])
    else:                       # (zoomed for real, as far as Safari goes)
        LOOK = '({ ...__view(), height: G().inner.offsetHeight - 26 - Math.min(8e6, 3e7 / devicePixelRatio) })'
        a = await ev(LOOK)
        await page.zoom(3)
        b = await ev(f'(async () => {{ await __s(150); return {LOOK}; }})()')
        c = await ev('(async () => { G().scroller.scrollTop = G().scroller.scrollHeight; await __s(150); return __view(); })()')
        await page.zoom(1)
        d = await ev(f'(async () => {{ await __s(150); return {LOOK}; }})()')
        check('zoomed in, where a browser lays out less: less height, the view stays, and the end is reached there too', [a['height'], b['height'], d['height'], b['first'] - a['first'], b['whole'], c['last'], c['whole'], d['last'], d['whole']], [0, 0, 0, 0, True, 2000001, True, 2000001, True])
    r = await ev('''(async () => { const t = T(); t.deleteRows(Array.from({ length: 1900000 }, (_, i) => i + 50000)); await __s(200); return [t.nrows, G().cursor.row, G().inner.offsetHeight, __view().last, __view().whole]; })()''')
    check('rows deleted until the rest fits: the end of what is left', r, [100000, 99999, 26 + 100001 * 22, 100001, True])
    await ev('SM.app.closeTable(T())')

    # ---- when rows and columns go ------------------------------------------------------------------------------------------------------------------
    await ev('__made()')
    await hand.click(await at(3, 1))
    r = [await ev('__here()')]
    await hand.key('ArrowRight')
    r.append(await ev('__here()'))
    await ev('T().setState([3], "excluded", true)')
    await ev('__s(60)')
    r.append(await ev('''(() => { const s = G().scroller, n = G().rows.querySelector('.sm-grow[data-row="3"] [role=rowheader]'); return [s.getAttribute('role'), +s.getAttribute('aria-rowcount'), +s.getAttribute('aria-colcount'), n.getAttribute('aria-label'), G().rows.querySelector('.is-cursor').getAttribute('aria-label'), G().head.querySelector('[data-col="1"]').getAttribute('aria-colindex')]; })()'''))
    await ev('T().setState([3], "excluded", false)')
    check('what a screen reader is told: the cell with the cursor, its row and column of how many, a missing value and a row\'s state in words', r,
          [['•', True, True, 5, 3], ['', True, True, 5, 4], ['grid', 14, 6, '4, excluded', 'missing', '3']])
    await hand.click(await at(11, 4))
    await ev('(() => { T().deleteRows([5, 6, 7, 8, 9, 10, 11]); T().removeColumn("twice"); })()')
    await ev('__s(60)')
    check('the cursor stays in the table when its row and column go', [(await sel())['cursor'], await says()], [[4, 3], 'row 5, day: 2025-01-29'])
    await ev("T().renameColumn('n', 'a longer name than before')")
    await ev('__s(60)')
    check('a renamed column is wide enough for its name', await ev("(() => { const n = G().head.querySelector('.sm-hcell[data-col=\"0\"] .sm-hname'); return n.scrollWidth <= n.clientWidth; })()"), True)

    # ---- a new table --------------------------------------------------------------------------------------------------------------------------------------
    await ev('__bar("File", "New Data Table")')
    await ev('__s(250)')
    await hand.click(await at(0, 0))
    await hand.type('Anna')
    await hand.key('Enter')
    check('a column with nothing in it becomes text when text is typed', await ev('[T().columns[0].dataType, T().columns[0].modelingType, T().columns[0].values.slice(0, 2), T().nrows]'), ['character', 'nominal', ['Anna', None], 20])
    await undo()
    check('... and Undo makes it a column of numbers again', await ev('[T().columns[0].dataType, T().columns[0].values.every(Number.isNaN)]'), ['numeric', True])
    await hand.click(await at(0, 0))
    await ev("__clip('paste', 'name\\tage (y)\\tborn\\nAnna\\t34\\t1990-05-17\\nBo\\t41,5\\t1983-01-02')")
    check('a table pasted into it becomes it: names, types and rows', [await ev('T().columns.map((c) => [c.name, c.dataType, (c.format || {}).kind || null])'), await ev('T().nrows'), await ev('__toast()')],
          [[['name', 'character', None], ['age (y)', 'numeric', None], ['born', 'numeric', 'date']], 2, 'Pasted 2 rows × 3 columns; the first row is the column names'])
    await undo()
    check('... in one step', await ev('[T().nrows, T().columns.length]'), [20, 1])

    # ---- the (i), the dark theme -------------------------------------------------------------------------------------------------------------------------------
    await ev("[...document.querySelectorAll('.sm-gridbar .kvot-info-btn, .sm-gridbar button[aria-label*=\"Working\"], .sm-gridbar .kvot-i')].filter((b) => b.offsetParent).pop()?.click()")
    await ev('__s(400)')
    check('the (i) at the end of the line above the grid', await ev("(() => { const p = [...document.querySelectorAll('h2, h3')].find((h) => h.textContent === 'Working with the cells' && h.offsetParent); return !!p; })()"), True)
    await shot(page, 'cells-02-info.png')
    check('no script errors, nothing on the console', (page.errors, page.console), ([], []))
    await page.close()

    page = await open_page(BASE + '/smui.html', dark=True)
    await started(page)
    hand = Hand(page)
    await page.ev('__made()')
    await hand.drag(await page.ev('__at(1, 0)'), await page.ev('__at(5, 2)'))
    r = await page.ev('''(() => { const g = G(), at = g.rows.querySelector('.sm-rhead.is-at'), no = g.rows.querySelector('.sm-rhead:not(.is-at)'); return [document.documentElement.classList.contains('dark') || document.documentElement.dataset.theme === 'dark', getComputedStyle(at).backgroundColor !== getComputedStyle(no).backgroundColor, getComputedStyle(g.blockEl).borderTopStyle]; })()''')
    check('the dark theme: the block and its marks are seen', r, [True, True, 'solid'])
    await shot(page, 'cells-03-dark.png')
    check('no script errors, nothing on the console (dark)', (page.errors, page.console), ([], []))
    await page.close()

    # ---- a phone ---------------------------------------------------------------------------------------------------------------------------------------------------
    page = await open_page(BASE + '/smui.html', width=390, height=844)
    await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True}, session=page.sid)
    await page.call('Emulation.setTouchEmulationEnabled', {'enabled': True}, session=page.sid)
    await started(page)
    await page.ev('__made()')

    async def tap(at_):
        await page.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': at_[0], 'y': at_[1]}]}, session=page.sid)
        await page.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}, session=page.sid)
        await page.ev('__s(120)')
    await tap(await page.ev('__at(2, 1)'))
    a = await page.ev('__sel()')
    await tap(await page.ev('__at(2, 1)'))
    b = await page.ev('__sel()')
    check('a phone: a tap takes the cursor, a tap on the same cell opens its editor', [a['cursor'], a['edit'], b['edit']], [[2, 1], None, '7'])
    check('... which is typed in without the page zooming (16 px), and nothing reaches past the screen', await page.ev('[parseFloat(getComputedStyle(G().editing.input).fontSize) >= 16, document.documentElement.scrollWidth <= innerWidth]'), [True, True])
    await shot(page, 'cells-04-phone.png')
    check('no script errors, nothing on the console (a phone)', (page.errors, page.console), ([], []))
    await page.close()


asyncio.run(main())
sys.exit(check.done())

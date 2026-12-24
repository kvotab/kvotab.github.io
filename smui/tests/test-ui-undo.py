#!/usr/bin/env python3
"""smui.html in a real browser: Edit > Undo and Redo over every change of a table (smui-app.js).

A walk: one change after another, each by the command that makes it (the
menus' items, the panels' icons, the dialogs, the grid), the table written
down after each: its name, notes and source, the columns with their ids,
order, types, formats, properties and formulas, the cells, the row states,
colours and markers. Then Undo to the beginning and Redo to the end, twice:
after every step the table is what it was there, whatever kind of step it is
(a copy of the table, some cells, a block, the columns' looks, added rows).
Each change is one step with a name, and what changes nothing is none.

Also: the thirty steps; a change after Undo, which ends Redo; two tables in
turn, each brought to the front; the steps of a closed table, which go with it.

Start a server on the repository root and headless Chrome (the recipe is in
../../rb/tests/README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults 8791, 9291),
then

    python3 smui/tests/test-ui-undo.py

Exit status 0 when every check passes.
"""
import asyncio
import sys

from cdp import BASE, Checks, open_page

check = Checks()

HELPERS = r'''
window.__s = (ms) => new Promise((r) => setTimeout(r, ms));
window.__until = async (f, ms = 5000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = f(); if (v) return v; await __s(15); } return null; };
window.T = () => SM.app.current;
window.G = () => SM.app.grid;
window.__steps = () => SM.app.undoStack.map((u) => u.label);
// all of a table that is anybody's work, as a text; what differs between two of them
window.__all = (t = window.__t) => JSON.stringify({ ...t.toJSON(), rowStates: Array.from(t.state, (v) => v & ~1), ids: t.columns.map((c) => c.id), widths: null, columns: t.toJSON().columns.map(({ width, ...c }) => c) });
window.__diff = (a, b) => { const x = JSON.parse(a), y = JSON.parse(b); return Object.keys(x).filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k])).map((k) => (k === 'columns' ? `columns ${x.columns.map((c, i) => [c, y.columns[i]]).filter(([p, q]) => JSON.stringify(p) !== JSON.stringify(q)).map(([p, q]) => `${p.name}: ${q ? Object.keys(p).filter((m) => JSON.stringify(p[m]) !== JSON.stringify(q[m])).join(' ') : 'gone'}`).join('; ')}` : k)); };
window.__pick = (names) => { const g = G(); g.colSel.clear(); for (const n of names) g.colSel.add(T().col(n).id); SM.app.emit('columnselection', g.selectedColumns()); };
window.__in = (items, label) => { const i = items.find((x) => x && x.label === label); if (!i) throw new Error(`no item ${label} among ${items.map((x) => x && x.label).join(', ')}`); if (i.disabled) throw new Error(`${label} is dimmed`); return i; };
window.__do = async (menu, ...path) => { let items = SM.app.menuItems(menu); for (const p of path.slice(0, -1)) { const s = __in(items, p).submenu; items = typeof s === 'function' ? s() : s; } const r = __in(items, path[path.length - 1]).action(); await __s(30); return r; };
window.__dialog = () => [...document.querySelectorAll('.sm-dialog')].pop();
// a form's fields by their labels, and its button
window.__fill = async (values, button) => { const d = await __until(__dialog); for (const [label, v] of Object.entries(values)) { const l = [...d.querySelectorAll('label')].find((x) => x.textContent.trim().startsWith(label)); if (!l) throw new Error(`no field ${label} among ${[...d.querySelectorAll('label')].map((x) => x.textContent.trim().slice(0, 24)).join(' / ')}`);
    const f = l.control || l.querySelector('input, select, textarea') || document.getElementById(l.htmlFor); if (f.type === 'checkbox') { if (f.checked !== v) f.click(); } else { f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true })); } }
  const b = button ? [...d.querySelectorAll('button')].find((x) => x.textContent === button) : d.querySelector('.sm-dialog-foot .primary'); if (!b) throw new Error(`no button ${button}`); b.click(); await __until(() => !d.isConnected); await __s(30); };
window.__made = () => { const n = 12, seq = (f) => Array.from({ length: n }, (_, i) => f(i));
  const t = window.__t = new SM.Table({ name: 'Walk', notes: 'made for the test', source: 'nowhere', columns: [
    { name: 'x', dataType: 'numeric', values: seq((i) => (i === 4 ? NaN : (i * 7) % 5 + i / 4)) }, { name: 'n', dataType: 'numeric', values: seq((i) => i % 3 + 1) },
    { name: 'site', dataType: 'character', values: seq((i) => ['north', 'south', null, 'east'][i % 4]) }, { name: 'day', dataType: 'numeric', format: { kind: 'date' }, values: seq((i) => Date.UTC(2025, 0, 1 + 7 * i)) } ] });
  SM.app.addTable(t); const k = t.addColumn({ name: 'twice', dataType: 'numeric', values: [] }); SM.formula.apply(t, k, ':x * 2'); SM.app.undoStack.length = 0; SM.app.redoStack.length = 0; };
// the changes, in turn: [what, how, the name of its step]
window.__walk = [
  ['a cell typed over', async () => { const g = G(); g.cursor = { row: 1, col: 0 }; g.startEdit(1, 0, '9'); g.commitEdit(); }, 'Edit Cell'],
  ['a block cleared', async () => { G().selectBlock(2, 0, 4, 2); G().clearCells(); }, 'Clear Cells'],
  ['filled down', async () => { G().selectBlock(5, 1, 7, 2); G().fillDown(); }, 'Fill'],
  ['cells pasted past the last row', async () => { const g = G(); g.cursor = { row: 10, col: 1 }; g.selectBlock(10, 1, 10, 1); const dt = new DataTransfer(); dt.setData('text/plain', '7\tq\n8\tr\n9\ts\n'); g.scroller.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, 'Paste'],
  ['the type by the icon of the Columns panel', async () => { [...document.querySelectorAll('.sm-collist li')].find((x) => x.querySelector('.sm-colname').textContent === 'n').querySelector('.sm-typebtn').click(); await __until(() => document.querySelector('.sm-menu')); [...document.querySelectorAll('.sm-menu button')].find((b) => /Nominal/.test(b.textContent)).click(); }, 'Modeling Type'],
  ['the type by the Cols menu', async () => { __pick(['x', 'day']); await __do('Cols', 'Modeling Type', 'Ordinal'); }, 'Modeling Type'],
  ['the column that labels the rows', async () => { __pick(['site']); await __do('Cols', 'Label'); }, 'Label'],
  ['columns reordered', async () => { __pick(['twice', 'n']); await __do('Cols', 'Reorder Columns', 'Move Selected to First'); }, 'Reorder Columns'],
  ['a column dragged in the panel', async () => { const li = (n) => [...document.querySelectorAll('.sm-collist li')].find((x) => x.querySelector('.sm-colname').textContent === n); __pick([]); const a = li('day'), b = li('n'), r = b.getBoundingClientRect(), o = { bubbles: true, cancelable: true, dataTransfer: new DataTransfer(), clientX: r.left + 9, clientY: r.top + 1 }; a.dispatchEvent(new DragEvent('dragstart', o)); b.dispatchEvent(new DragEvent('dragover', o)); b.dispatchEvent(new DragEvent('drop', o)); a.dispatchEvent(new DragEvent('dragend', o)); }, 'Move Column'],
  ['a new row typed under the last', async () => { const g = G(), r = T().nrows; g.startEdit(r, T().colIndex('site'), 'n'); g.editing.input.value = 'new'; g.commitEdit(); }, 'Add Row'],
  ['a row by the button, and what is typed then', async () => { [...document.querySelectorAll('.sm-view button')].find((b) => b.offsetParent && b.textContent === '+ Row').click(); await __s(30); const g = G(); g.startEdit(g.cursor.row, T().colIndex('site'), 'w'); g.commitEdit(); }, 'Add Row'],
  ['rows added at the start', async () => { __do('Rows', 'Add Rows…'); await __fill({ 'How many rows': '2', Where: 'start' }); }, 'Add Rows'],
  ['the table renamed', async () => { const r = __in(SM.app.tableMenu(), 'Rename Table…').action(); await __fill({ Name: 'Walked' }); await r; }, 'Rename Table'],
  ['its notes', async () => { const r = __in(SM.app.tableMenu(), 'Table Notes…').action(); await __fill({ Notes: 'other words', Source: 'somewhere' }); await r; }, 'Table Notes'],
  ['rows excluded', async () => { T().select([3, 4]); await __do('Rows', 'Exclude/Unexclude'); }, 'Exclude rows'],
  ['rows hidden and excluded', async () => { T().select([5, 6]); await __do('Rows', 'Hide and Exclude'); }, 'Hide and Exclude'],
  ['a colour', async () => { T().select([1, 2]); await __do('Rows', 'Colors', 'Red'); }, 'Colors'],
  ['a marker', async () => { await __do('Rows', 'Markers', 'square'); }, 'Markers'],
  ['coloured by a column', async () => { __pick(['site']); const r = __do('Rows', 'Color or Mark by Column…'); await __fill({ 'Set markers': true }); await r; }, 'Color or Mark by Column'],
  ['rows to the top', async () => { T().select([9, 10]); await __do('Rows', 'Move Selected Rows to Top'); }, 'Move Rows'],
  ['sorted by a column', async () => { __in(__in(SM.app.columnMenu(T().col('x')), 'Sort').submenu, 'Descending').action(); }, 'Sort by x'],
  ['rows deleted', async () => { T().select([0, 5]); __do('Rows', 'Delete 2 Selected Rows'); await __fill({}, 'Delete'); }, 'Delete Rows'],
  ['row states cleared', async () => { await __do('Rows', 'Clear Row States'); }, 'Clear Row States'],
  ['a new column with a formula', async () => { __do('Cols', 'New Column…'); await __fill({ 'Column name': 'sum', Formula: ':x + :n' }); }, 'New Column'],
  ['Column Info: a name, a format', async () => { SM.app.columnInfo(T().col('x')); await __fill({ 'Column name': 'height', Notes: 'in metres' }); }, 'Column Info'],
  ['a column deleted that formulas use', async () => { __pick(['n']); await __do('Cols', 'Delete Column'); }, 'Delete Column'],
];
'''


async def main():
    page = await open_page(BASE + '/smui.html')
    ev = page.ev
    for _ in range(300):
        if await ev('!!(window.SM && SM.app && SM.app.started && SM.importer)'):
            break
        await asyncio.sleep(0.2)
    await ev(HELPERS)
    await ev('__made()')
    r = await ev('''(async () => { window.__at = [__all()]; const out = []; for (const [what, how, name] of __walk) { const n = SM.app.undoStack.length; let e = null; try { await how(); await __s(40); } catch (x) { e = x.message; }
      document.querySelectorAll('.sm-menu').forEach((m) => m.remove()); const now = __all(); out.push([what, e, __steps().slice(n), name, now !== __at[__at.length - 1]]); __at.push(now); } return out; })()''', timeout=60)
    for what, err, steps, name, changed in r:
        check(f'{what}: changed, one step', [err, steps, changed], [None, [name], True])
    n = len(r)
    check('all of them are steps of Undo', await ev('SM.app.undoStack.length'), n)
    for way in ('', 'once more: '):
        r = await ev(f'''(async () => {{ const bad = []; for (let k = {n} - 1; k >= 0; k--) {{ const was = SM.app.undoStack.length; SM.app.undo(); await __s(8); if (SM.app.undoStack.length !== was - 1) bad.push(`${{__walk[k][0]}}: no step back`); const now = __all(); if (now !== __at[k]) bad.push([__walk[k][0], ...__diff(__at[k], now)]); }} return bad; }})()''', timeout=60)
        check(f'{way}Undo, back to the beginning: after every step the table is what it was there', r, [])
        r = await ev(f'''(async () => {{ const bad = []; for (let k = 1; k <= {n}; k++) {{ SM.app.redo(); await __s(8); const now = __all(); if (now !== __at[k]) bad.push([__walk[k - 1][0], ...__diff(__at[k], now)]); }} return [bad, SM.app.redoStack.length]; }})()''', timeout=60)
        check(f'{way}Redo, on to the end', r, [[], 0])
    check('the tab and the panel have the name', await ev("[SM.app.tabOf(__t).title, document.querySelector('.sm-tablename').selectedOptions[0].textContent, document.querySelector('.sm-tab.is-active .sm-tabtitle').textContent]"), ['Walked'] * 3)

    # ---- what changes nothing
    r = await ev('''(async () => { SM.app.undoStack.length = 0; const n = () => SM.app.undoStack.length, out = {}; const c = T().columns.find((x) => x.isNumeric);
      [...document.querySelectorAll('.sm-collist li')].find((x) => x.dataset.id === c.id).querySelector('.sm-typebtn').click(); await __until(() => document.querySelector('.sm-menu')); [...document.querySelectorAll('.sm-menu button')].find((b) => b.getAttribute('aria-checked') === 'true').click(); await __s(40); out.type = n();
      const r = __in(SM.app.tableMenu(), 'Rename Table…').action(); await __fill({ Name: T().name }); await r; out.name = n();
      const q = __in(SM.app.tableMenu(), 'Table Notes…').action(); await __fill({}); await q; out.notes = n();
      const g = G(); g.startEdit(1, 0); g.commitEdit(); out.cell = n(); return out; })()''')
    check('the same type, the same name, the same notes, a cell left as it was: no step', r, {'type': 0, 'name': 0, 'notes': 0, 'cell': 0})

    # ---- the thirty steps, Redo that ends, closed tables, two in turn
    r = await ev('''(async () => { const t = T(); SM.app.undoStack.length = 0; for (let k = 0; k < 40; k++) { SM.app.recordCells(t, `cell ${k}`, [[0, t.columns[0].id]]); t.setCell(0, t.columns[0].id, k); } const out = [SM.app.undoStack.length, __steps()[0]]; while (SM.app.undoStack.length) SM.app.undo(); out.push(t.columns[0].values[0], SM.app.redoStack.length);
      SM.app.redo(); SM.app.recordCells(t, 'another', [[0, t.columns[0].id]]); t.setCell(0, t.columns[0].id, 77); out.push(SM.app.redoStack.length); return out; })()''')
    check('thirty steps are kept, the last ones; a change after Undo ends Redo', r, [30, 'cell 10', 9, 30, 0])
    r = await ev('''(async () => { const a = T(), b = new SM.Table({ name: 'Other', columns: [{ name: 'k', dataType: 'numeric', values: [1, 2] }] }); SM.app.addTable(b); SM.app.recordCells(b, 'in Other', [[0, b.columns[0].id]]); b.setCell(0, 'k', 5); SM.app.showTab(SM.app.tabOf(a)); SM.app.recordCells(a, 'in Walked', [[0, a.columns[0].id]]); a.setCell(0, a.columns[0].id, 6);
      const out = []; SM.app.undo(); out.push(SM.app.activeTab.title, a.columns[0].values[0]); SM.app.undo(); out.push(SM.app.activeTab.title, b.columns[0].values[0]); SM.app.redo(); SM.app.closeTable(b); await __s(60); const d = __dialog(); if (d) { [...d.querySelectorAll('button')].find((x) => x.classList.contains('primary')).click(); await __s(60); }
      document.querySelectorAll('.sm-toast').forEach((t) => t.remove()); const n = SM.app.undoStack.length; SM.app.undo(); out.push(SM.app.tables.includes(b), [...document.querySelectorAll('.sm-toast')].map((t) => t.textContent).join('|'), n - SM.app.undoStack.length); return out; })()''')
    check('two tables in turn: each comes to the front for its step; the steps of a closed one go with it', r, ['Walked', 77, 'Other', 1, False, 'Undid: another', 1])
    check('no script errors, nothing on the console', (page.errors, page.console), ([], []))
    await page.close()


asyncio.run(main())
sys.exit(check.done())

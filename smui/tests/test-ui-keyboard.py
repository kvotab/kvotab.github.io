#!/usr/bin/env python3
"""smui.html in a real browser: the keyboard's place, with real mouse and key events (smui-ui.js, smui-app.js).

A menu and a dialog take the keyboard; when they go it is back where it was.
From the grid, a command of the menu bar chosen with the mouse, a dialog
closed by Escape, by its button and by Enter: the arrows go on in the grid.
A cell's editor left open by a menu; a text field; a submenu left by Escape;
a red triangle in a report. A dialog that opens over a dialog. A report made
by a dialog has the keyboard, and Page Down scrolls it, in a group of its own
too; a tab clicked gives it to what the tab shows, the arrows go along the
tabs; a tab closed. The menus by the keyboard alone: down opens, Home, End, a
letter, right and left to the menu beside, into a submenu and out, Escape to
the menu's name. A launch dialog by the keyboard alone: columns selected, put
into a role, taken out of it, moved along it; Fit Model's effects; Column
Info's value order, and every label of it tied to its field.

Start a server on the repository root and headless Chrome (the recipe is in
../../rb/tests/README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults 8791, 9291),
then

    python3 smui/tests/test-ui-keyboard.py

Exit status 0 when every check passes.
"""
import asyncio
import json
import sys

from cdp import BASE, Checks, Hand, open_page, wait_engine

check = Checks()
CTRL, META, SHIFT, ALT = 2, 4, 8, 1

HELPERS = r'''
window.__s = (ms) => new Promise((r) => setTimeout(r, ms));
window.__until = async (f, ms = 8000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = f(); if (v) return v; await __s(30); } return null; };
window.G = () => SM.app.grid;
window.__mid = (e, dx = 0.5, dy = 0.5) => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width * dx, r.top + r.height * dy]; };
window.__cell = (row, col) => __mid(G().rows.querySelector(`.sm-grow[data-row="${row}"] .sm-cell[data-c="${col}"]`));
window.__menu = (name) => __mid([...document.querySelectorAll('.sm-menubar button')].find((b) => b.textContent === name));
window.__item = (label) => __mid([...document.querySelectorAll('.sm-menu button')].filter((b) => b.querySelector('.sm-label').textContent === label).pop());
window.__button = (label) => __mid([...[...document.querySelectorAll('.sm-dialog')].pop().querySelectorAll('button')].find((b) => b.textContent === label));
window.__tab = (title) => __mid([...document.querySelectorAll('.sm-tab')].find((b) => b.querySelector('.sm-tabtitle').textContent === title), 0.3);
// what has the keyboard, in a word
window.__who = () => { const e = document.activeElement; if (!e || e === document.body) return 'nothing';
  if (e.closest('.sm-menu')) return `item ${e.querySelector('.sm-label').textContent}`; if (e.closest('.sm-menubar')) return `menu ${e.textContent}`; if (e.closest('.sm-dialog')) return `dialog ${e.closest('.sm-dialog').querySelector('h2').textContent}`;
  if (e.classList.contains('sm-tab')) return `tab ${e.querySelector('.sm-tabtitle').textContent}`; if (e.closest('.sm-grid')) return e.tagName === 'INPUT' ? 'editor' : 'grid'; if (e.classList.contains('sm-reportbody')) return 'report';
  return e.getAttribute('aria-label') || e.className || e.tagName; };
window.__open = () => [...document.querySelectorAll('.sm-menubar button.is-open')].map((b) => b.textContent)[0] || null;
window.__made = () => { const rng = SM.util.rng('keys'); const t = new SM.Table({ name: 'Five', columns: 'abcde'.split('').map((name) => ({ name, dataType: 'numeric', values: Array.from({ length: 60 }, () => +rng.normal().toFixed(3)) })) }); SM.app.addTable(t); };
'''


async def main():
    page = await open_page(BASE + '/smui.html', width=1500, height=760)
    ev = page.ev
    for _ in range(300):
        if await ev('!!(window.SM && SM.app && SM.app.started && SM.importer)'):
            break
        await asyncio.sleep(0.2)
    await ev(HELPERS)
    hand = Hand(page)

    async def choose(menu, *path):
        await hand.click(await ev(f'__menu({json.dumps(menu)})'))
        for label in path:
            await asyncio.sleep(0.08)
            await hand.click(await ev(f'__item({json.dumps(label)})'))
        await asyncio.sleep(0.12)

    async def arrows():
        """Whether the down arrow moves the grid's cursor; what has the keyboard."""
        a = await ev('G().cursor.row')
        await hand.key('ArrowDown')
        await asyncio.sleep(0.03)
        return [await ev('G().cursor.row') - a, await ev('__who()')]

    await ev('__made()')
    check('a table that opens has the keyboard: the arrows move in it at once', await arrows(), [1, 'grid'])

    # ---- from the grid, by the mouse
    await hand.click(await ev('__cell(2, 1)'))
    await choose('Rows', 'Clear Row States')
    check('a command of the menu bar: the arrows go on in the grid', await arrows(), [1, 'grid'])
    await choose('Cols', 'Column Width', 'Automatic')
    check('... one of a submenu', await arrows(), [1, 'grid'])
    await hand.click(await ev("__menu('Rows')"))
    await asyncio.sleep(0.08)
    await hand.key('Escape')
    check('a menu left by Escape', await arrows(), [1, 'grid'])
    await hand.click(await ev("__menu('Rows')"))
    await asyncio.sleep(0.08)
    await hand.click(await ev("__item('Row Selection')"))
    await asyncio.sleep(0.08)
    await hand.key('ArrowDown')
    await hand.key('Escape')
    check('... and a submenu', [*await arrows(), await ev("document.querySelectorAll('.sm-menu').length")], [1, 'grid', 0])
    await choose('Edit', 'Go to Row…')
    a = await ev('__who()')
    await hand.key('Escape')
    check('a dialog has the keyboard, and Escape gives it back', [a, *await arrows()], ['dialog Go to Row', 1, 'grid'])
    await choose('Edit', 'Go to Row…')
    await hand.key('a', META, 'selectAll')
    await hand.type('20')
    await hand.key('Enter')
    await asyncio.sleep(0.12)
    check('... Enter, from the row it went to', [await ev('G().cursor.row'), *await arrows()], [19, 1, 'grid'])
    await choose('Cols', 'New Column…')
    await hand.click(await ev("__button('Cancel')"))
    await asyncio.sleep(0.1)
    check('... a button of it', await arrows(), [1, 'grid'])
    await hand.click(await ev('__cell(18, 1)'), n=2)
    await hand.key('a', META, 'selectAll')
    await hand.type('7')
    await choose('Rows', 'Clear Row States')
    check('an editor left open for a menu: what was typed is stored, and the grid has the keyboard', [await ev('SM.app.current.columns[1].values[18]'), *await arrows()], [7, 1, 'grid'])
    await hand.click(await ev('__mid(SM.app.panels.colFilter)'))
    await choose('Rows', 'Clear Row States')
    check('from a text field, back to it', await ev('__who()'), 'Filter columns')
    await hand.click(await ev('__cell(3, 2)'))
    await hand.click(await ev('__cell(3, 2)'), button='right')
    await asyncio.sleep(0.08)
    await hand.click(await ev("__item('Copy')"))
    check('a cell\'s right click', await arrows(), [1, 'grid'])
    await hand.click(await ev('__mid(SM.app.panels.colFilter)'))
    await hand.click(await ev('__cell(5, 2)'), button='right')
    await asyncio.sleep(0.08)
    await hand.key('Escape')
    check('... made from elsewhere: the grid', await arrows(), [1, 'grid'])

    # ---- by the keyboard alone
    await ev("SM.app.current.select([]); [...document.querySelectorAll('.sm-menubar button')].find((b) => b.textContent === 'Rows').focus()")
    await hand.key('ArrowDown')
    await asyncio.sleep(0.08)
    r = [await ev('__who()')]
    for k in ('End', 'Home', 'd', 'c'):
        await hand.key(k)
        r.append(await ev('__who()'))
    check('the down arrow opens a menu; End, Home, and a letter to the item that begins with it', r, ['item Row Selection', 'item Add Rows…', 'item Row Selection', 'item Data Filter', 'item Clear Row States'])
    await hand.key('ArrowRight')
    await asyncio.sleep(0.08)
    r = [await ev('[__open(), __who().startsWith("item ")]')]
    await hand.key('ArrowLeft')
    await asyncio.sleep(0.08)
    await hand.key('ArrowLeft')
    await asyncio.sleep(0.08)
    r.append(await ev('[__open(), document.querySelectorAll(".sm-menu").length]'))
    check('right and left: the menus beside', r, [['Cols', True], ['Tables', 1]])
    await hand.key('ArrowRight')
    await asyncio.sleep(0.08)
    await hand.key('ArrowRight')
    await asyncio.sleep(0.08)
    r = [await ev('[__open(), __who()]')]
    await hand.key('ArrowLeft')
    await asyncio.sleep(0.05)
    r.append(await ev('[__open(), __who(), document.querySelectorAll(".sm-menu").length]'))
    check('... on an item with a submenu, right goes into it and left out of it', r, [['Rows', 'item Select All Rows'], ['Rows', 'item Row Selection', 1]])
    await hand.key('Escape')
    check('Escape: the menu\'s name', await ev('__who()'), 'menu Rows')
    await hand.key('ArrowDown')
    await asyncio.sleep(0.08)
    await hand.key('ArrowDown')
    await hand.key('Enter')
    await asyncio.sleep(0.08)
    check('a command chosen by the keys: the menu\'s name', await ev('__who()'), 'menu Rows')

    # ---- a dialog over a dialog
    await hand.click(await ev('__cell(2, 1)'))
    await ev("SM.ui.dialog({ title: 'First', body: SM.util.el('input', { type: 'text', 'aria-label': 'one' }), buttons: [{ label: 'Close' }] }); __s(60)")
    await ev("SM.ui.dialog({ title: 'Second', body: SM.util.el('input', { type: 'text', 'aria-label': 'two' }), buttons: [{ label: 'Close' }] }); __s(60)")
    r = [await ev('__who()')]
    await hand.key('Escape')
    r.append(await ev('[__who(), document.activeElement.getAttribute("aria-label")]'))
    await hand.key('Escape')
    check('a dialog over a dialog: back to the first one\'s field, then to the grid', [*r, *await arrows()], ['dialog Second', ['dialog First', 'one'], 1, 'grid'])

    # ---- what comes up by itself while a menu is open, as when a file has been read
    read = "SM.ui.dialog({ title: 'Read', body: SM.util.el('input', { type: 'text', 'aria-label': 'x' }), buttons: [{ label: 'Close' }] }); __s(60).then(() => [__who(), document.querySelectorAll('.sm-menu').length, __open()])"
    await hand.click(await ev('__cell(2, 1)'))
    await hand.click(await ev("__menu('Rows')"))
    await ev('__until(() => __who().startsWith("item "))')
    r = [await ev(read)]
    await hand.key('Escape')
    r.append(await arrows())
    await ev("[...document.querySelectorAll('.sm-menubar button')].find((b) => b.textContent === 'Rows').focus()")
    await hand.key('ArrowDown')
    await ev('__until(() => __who().startsWith("item "))')
    r.append(await ev(read))
    await hand.key('Escape')
    r.append(await ev('__who()'))
    check('a dialog while a menu is open: the menu goes, and after the dialog the keyboard is where it was before both', r, [['dialog Read', 0, None], [1, 'grid'], ['dialog Read', 0, None], 'menu Rows'])
    await hand.click(await ev('__cell(2, 1)'))
    await hand.click(await ev("__menu('Rows')"))
    await ev('__until(() => __who().startsWith("item "))')
    await ev("SM.app.addTable(new SM.Table({ name: 'Came', columns: [{ name: 'n', dataType: 'numeric', values: Array.from({ length: 40 }, (_, i) => i) }] }))")
    check('a table: the menu, which was about the one before, goes, and the arrows move in the new one', [await ev('[document.querySelectorAll(".sm-menu").length, __open(), SM.app.current.name]'), *await arrows()], [[0, None, 'Came'], 1, 'grid'])
    await ev("SM.app.closeTable(SM.app.current); __s(60).then(() => { const d = [...document.querySelectorAll('.sm-dialog')].pop(); if (d) d.querySelector('.primary').click(); return __s(60); })")
    await ev("SM.app.showTab(SM.app.tabOf(SM.app.tables[0]))")

    # ---- a launch dialog, Fit Model and Column Info without the pointer
    await ev('''(() => { window.__role = (i = 0) => { const u = document.querySelectorAll('.sm-launch-dialog .sm-role-list')[i]; const nm = (l) => l.map((x) => x.querySelector('.sm-colname').textContent).join(' ');
        const at = u.getAttribute('aria-activedescendant'), li = at && document.getElementById(at); return [nm([...u.children]), nm([...u.children].filter((x) => x.getAttribute('aria-selected') === 'true')), li ? li.textContent : null]; };
      window.__picked = () => [...document.querySelectorAll('.sm-pick-list li[aria-selected=true]')].map((x) => x.textContent).join(''); })()''')
    await choose('Analyze', await ev("SM.app.menuItems('Analyze').find((x) => /^Distribution/.test(x.label)).label"))
    await ev('__until(() => document.activeElement.classList.contains("sm-pick-list"))')
    await hand.key('Home')
    r = [await ev('__picked()')]
    await hand.key('End', SHIFT)
    r.append(await ev('__picked()'))
    await hand.key('ArrowUp', SHIFT)
    r.append(await ev('__picked()'))
    await hand.key('Enter')
    r.append((await ev('__role()'))[0])
    check('a launch dialog: columns selected by the keys, and Enter puts them in the first role', r, ['a', 'abcde', 'abcd', 'a b c d'])
    await hand.key('Tab')
    await hand.key('Tab')
    check('two stops of the Tab key further is the role\'s own list', await ev('[document.activeElement.className, document.activeElement.getAttribute("aria-label")]'), ['sm-role-list', 'Y, Columns'])
    await hand.key('ArrowDown')
    await hand.key('ArrowDown')
    r = [await ev('__role()')]
    await hand.key('ArrowDown', ALT)
    r.append(await ev('__role()'))
    await hand.key('Delete')
    r.append(await ev('__role()'))
    await hand.key('ArrowUp', SHIFT)
    await hand.key('Backspace', vk=8)
    r.append(await ev('__role()'))
    check('... in it, the arrows select, alt with an arrow moves a column along, Delete takes it out and goes to the next', r,
          [['a b c d', 'b', 'b'], ['a c b d', 'b', 'b'], ['a c d', '', 'd'], ['a', '', 'a']])
    await hand.key('Enter')
    check('... Enter is OK', await ev('__until(() => !document.querySelector(".sm-launch-dialog"), 3000).then(() => SM.app.reports.length)'), 1)
    await ev('SM.app.closeReport(SM.app.reports[0]); G().scroller.focus()')
    await choose('Analyze', await ev("SM.app.menuItems('Analyze').find((x) => /^Fit Model/.test(x.label)).label"))
    await ev('__until(() => document.activeElement.classList.contains("sm-pick-list"))')
    await ev("(() => { const li = [...document.querySelectorAll('.sm-pick-list li')]; for (const k of [1, 2, 3]) li[k].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, ctrlKey: k > 1 })); [...document.querySelectorAll('.sm-fm-construct button')].find((b) => b.textContent === 'Add').click(); document.querySelector('.sm-fm-effects').focus(); window.__eff = () => { const u = document.querySelector('.sm-fm-effects'), t = (l) => l.map((x) => x.textContent).join(' '); return [t([...u.children]), t([...u.children].filter((x) => x.classList.contains('is-selected')))]; }; })()")
    r = [await ev('__eff()')]
    await hand.key('End')
    await hand.key('ArrowUp', ALT)
    r.append(await ev('__eff()'))
    await hand.key('ArrowUp', ALT)
    r.append(await ev('__eff()'))
    await hand.key('Delete')
    r.append(await ev('__eff()'))
    check('Fit Model\'s effects: selected, moved and taken out by the keys', r, [['b c d', ''], ['b d c', 'd'], ['d b c', 'd'], ['b c', '']])
    await hand.key('Escape')
    await ev("(() => { SM.app.addTable(new SM.Table({ name: 'Levels', columns: [{ name: 'size', dataType: 'character', modelingType: 'ordinal', values: ['large', 'medium', 'small', 'small'] }] })); SM.app.columnInfo(SM.app.current.columns[0]); })()")
    r = await ev('''__s(80).then(() => { const d = document.querySelector('.sm-dialog'); return [[...d.querySelectorAll('label')].filter((l) => l.getClientRects().length && !l.control).map((l) => l.textContent),
      [...d.querySelectorAll('input, select, textarea')].filter((f) => f.getClientRects().length && !(f.labels && f.labels.length) && !f.getAttribute('aria-label')).map((f) => f.className || f.type)]; })''')
    check('Column Info: every label is a field\'s, and every field has a name', r, [[], []])
    await hand.click(await ev("__mid([...document.querySelectorAll('.sm-dialog label')].find((l) => l.textContent === 'Notes'))"))
    check('... a click on the words goes into the field', await ev('document.activeElement.tagName'), 'TEXTAREA')
    await ev("document.querySelector('.sm-orderlist').focus()")
    await hand.key('End')
    await hand.key('ArrowUp', ALT)
    await hand.key('ArrowUp', ALT)
    check('... the value order by the keys', await ev("[...document.querySelectorAll('.sm-orderlist li')].map((x) => x.textContent + (x.classList.contains('is-selected') ? '*' : ''))"), ['small*', 'large', 'medium'])
    await hand.click(await ev("__button('OK')"))
    check('... and OK', await ev("__s(80).then(() => SM.app.current.levels('size'))"), ['small', 'large', 'medium'])
    await ev("SM.app.closeTable(SM.app.current); __s(60).then(() => { const d = [...document.querySelectorAll('.sm-dialog')].pop(); if (d) d.querySelector('.primary').click(); return __s(60); })")
    await ev("SM.app.showTab(SM.app.tabOf(SM.app.tables[0]))")

    # ---- reports and tabs
    check('the engine starts', await wait_engine(page), 'ready')
    await choose('Analyze', await ev("SM.app.menuItems('Analyze').find((x) => /^Distribution/.test(x.label)).label"))
    await ev("document.querySelector('.sm-pick-list').focus()")
    await hand.key('ArrowDown')
    for _ in range(3):
        await hand.key('ArrowDown', SHIFT)
    await hand.key('Enter')
    await hand.click(await ev("__button('OK')"))
    await ev('__until(() => SM.app.reports.length && SM.app.reports[0].body.scrollHeight > 1500, 60000)', timeout=70)
    r = [await ev('__who()')]
    await hand.key('PageDown', vk=34)
    r.append(await ev('__until(() => SM.app.reports[0].body.scrollTop > 100, 3000)'))
    check('a report made by a dialog has the keyboard: Page Down scrolls it', r, ['report', True])
    title = await ev('SM.app.reports[0].title')
    await ev('(async () => { const b = SM.app.reports[0].body; for (let still = 0; still < 4;) { still = b.scrollTop === 0 ? still + 1 : 0; b.scrollTop = 0; await __s(60); } })()')      # (Page Down scrolls smoothly: until it has ended)
    await hand.click(await ev("__mid(SM.app.reports[0].body.querySelector('.sm-ob-menu'))"))
    r = [await ev('__until(() => __who().startsWith("item "), 3000)')]
    await hand.key('Escape')
    await hand.key('PageDown', vk=34)
    r.append(await ev('__until(() => SM.app.reports[0].body.scrollTop > 100, 3000)'))
    check('a red triangle\'s menu, left again: Page Down goes on', r, [True, True])
    await hand.click(await ev("__tab('Five')"))
    check('the table\'s tab clicked: the arrows move in the grid', await arrows(), [1, 'grid'])
    await hand.click(await ev(f'__tab({json.dumps(title)})'))
    check('... the report\'s', await ev('__who()'), 'report')
    await ev("[...document.querySelectorAll('.sm-tab')].find((b) => b.querySelector('.sm-tabtitle').textContent === 'Five').focus()")
    await hand.key('Enter')
    await hand.key('ArrowRight')
    check('by the keyboard, the arrows go along the tabs', await ev('[__who(), SM.app.activeTab.title]'), [f'tab {title}', title])
    await hand.click(await ev("__mid([...document.querySelectorAll('.sm-tab')].find((b) => b.classList.contains('is-active')).querySelector('.sm-tabclose'))"))
    await asyncio.sleep(0.1)
    check('a report\'s tab closed: the tab that comes to the front', [await ev('SM.app.activeTab.kind'), await ev('__who()') != 'nothing'], ['table', True])
    await ev('SM.app.undo()')
    await ev('__until(() => SM.app.reports.length && SM.app.reports[0].body.scrollHeight > 1500, 60000)', timeout=70)

    # two groups side by side: the report comes in the group in use
    r = await ev('''(async () => { const t = SM.app.tabOf(SM.app.tables[0]), rep = SM.app.tabOf(SM.app.reports[0]); SM.app.dock.split(rep, rep.group, 'right'); await __s(100); SM.app.showTab(t); G().scroller.focus(); return [SM.app.dock.groups.length, __who(), SM.app.activeTab.title]; })()''')
    check('two groups side by side', r, [2, 'grid', 'Five'])
    await ev("window.__n = SM.app.reports.length; SM.app.showTab(SM.app.tabOf(SM.app.reports[0])); SM.app.reports[0].body.focus()")
    await choose('Analyze', await ev("SM.app.menuItems('Analyze').find((x) => /^Distribution/.test(x.label)).label"))
    await ev("document.querySelector('.sm-pick-list').focus()")
    await hand.key('ArrowDown')
    await hand.key('Enter')
    await hand.click(await ev("__button('OK')"))
    await ev('__until(() => SM.app.reports.length > __n, 20000)', timeout=30)
    await asyncio.sleep(0.15)
    check('... a new report has the keyboard, in its group, the table still in sight', await ev('[__who(), document.activeElement === SM.app.activeTab.report.body, SM.app.activeTab.report === SM.app.reports[SM.app.reports.length - 1], !!G().scroller.getClientRects().length]'), ['report', True, True, True])

    check('no script errors, nothing on the console', (page.errors, page.console), ([], []))
    await page.close()


asyncio.run(main())
sys.exit(check.done())

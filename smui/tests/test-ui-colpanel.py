#!/usr/bin/env python3
"""smui.html in a real browser: the Columns panel (smui-panels.js), worked with real mouse and key events.

Clicks, with shift and with ctrl/⌘, select columns in the panel and in the
grid at once, and mark the items that are there: none is made anew. A drag
moves a column above or below the name where it is let go, and to the end;
of several selected ones it takes all along, in their order; onto its own
place it does nothing. The keyboard: from the filter into the list, arrows,
Home, End and a page, a range by shift, going without selecting by ctrl/⌘
and Space, all, none, Enter for Column Info, alt with an arrow to move the
columns (one step of Undo for a run of presses), the menu key, copy; one stop
of the Tab key for the list, however long. A list with a filter. The icon's
menu and the star. Reorder Columns in the Cols menu. By touch. Many columns.

Start a server on the repository root and headless Chrome (the recipe is in
../../rb/tests/README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults 8791, 9291),
then

    python3 smui/tests/test-ui-colpanel.py

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every
check passes.
"""
import asyncio
import os
import sys

from cdp import BASE, ENGINE, Checks, Hand, open_page

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()
CTRL, META, SHIFT, ALT = 2, 4, 8, 1

HELPERS = r'''
window.__s = (ms) => new Promise((r) => setTimeout(r, ms));
window.P = () => SM.app.panels;
window.L = () => SM.app.panels.colList;
window.T = () => SM.app.current;
window.__li = (name) => [...L().children].find((x) => x.querySelector('.sm-colname').textContent === name);
window.__mid = (e, dx = 0.5, dy = 0.5) => { if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width * dx, r.top + r.height * dy]; };
window.__name = (n) => __mid(__li(n).querySelector('.sm-colname'), 0.2);
window.__order = () => T().columns.map((c) => c.name).join('');
// what is selected in the panel, in the grid's headings, and where the keyboard is
window.__sel = () => [...L().children].filter((x) => x.getAttribute('aria-selected') === 'true' && x.classList.contains('is-selected')).map((x) => x.querySelector('.sm-colname').textContent).join('');
window.__heads = () => [...SM.app.grid.head.querySelectorAll('.sm-hcell.is-selected')].map((x) => T().columns[+x.dataset.col].name).join('');
window.__at = () => { const id = L().getAttribute('aria-activedescendant'), e = id && document.getElementById(id); return e ? e.querySelector('.sm-colname').textContent : null; };
window.__steps = () => SM.app.undoStack.map((u) => u.label);
window.__count = () => P().colCount.textContent;
window.__drag = async (from, to, below, { over = null } = {}) => {
  const a = __li(from), b = to ? __li(to) : L(), r = b.getBoundingClientRect(), dt = new DataTransfer();
  const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 40, clientY: below ? r.bottom - 2 : r.top + 2 };
  a.dispatchEvent(new DragEvent('dragstart', o)); b.dispatchEvent(new DragEvent('dragover', o)); if (over) over(); b.dispatchEvent(new DragEvent('drop', o)); a.dispatchEvent(new DragEvent('dragend', o));
  await __s(40); return __order(); };
window.__line = () => [...L().querySelectorAll('.sm-drop-before, .sm-drop-after')].map((x) => (x.classList.contains('sm-drop-after') ? 'below ' : 'above ') + x.querySelector('.sm-colname').textContent);
window.__made = (names = 'abcdefg') => { const t = new SM.Table({ name: 'Letters', columns: names.split('').map((n, k) => (n === 'g' ? { name: n, dataType: 'character', values: ['x', 'y', 'z'] } : { name: n, dataType: 'numeric', values: [k + 1, k + 2, -k] })) }); SM.app.addTable(t); return __order(); };
'''


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.4)
        await page.shot(os.path.join(SHOTS, name))


async def started(page):
    for _ in range(300):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.importer)'):
            break
        await asyncio.sleep(0.2)
    await page.ev(HELPERS)


async def pointer(page, hand):
    ev = page.ev
    click = lambda n, mods=0, **k: hand_click(page, hand, n, mods, **k)
    check('the table of the test', await ev('__made()'), 'abcdefg')
    await ev('window.__b = __li("b")')
    await click('b')
    check('a click selects the column, in the panel and in the grid', await ev('[__sel(), __heads(), __count(), __at(), document.activeElement === L()]'), ['b', 'b', '1/7', 'b', True])
    await click('e', SHIFT)
    check('with shift, all between', await ev('[__sel(), __heads(), __count()]'), ['bcde', 'bcde', '4/7'])
    await click('d', META)
    await click('g', META)
    check('with ctrl/⌘, one less and one more', await ev('[__sel(), __heads()]'), ['bceg', 'bceg'])
    check('... the items are those that were there: a drag is not cut off', await ev('__li("b") === __b && __b.isConnected'), True)
    await click('c')
    await click('c')
    check('a click on the only one selected lets it go', await ev('[__sel(), __heads(), __count()]'), ['', '', '7'])
    r = await ev('(async () => { const h = SM.app.grid.head.querySelector(".sm-hcell[data-col=\'5\']"), q = h.getBoundingClientRect(); return [q.left + 20, q.top + 8]; })()')
    await hand.click(r)
    check('a heading clicked in the grid is marked in the panel', await ev('[__sel(), __li("b") === __b]'), ['f', True])
    await ev('SM.app.grid.colSel.clear(); SM.app.emit("columnselection", [])')

    # ---- drags
    check('dragged onto the upper half of a name: above it', await ev('__drag("a", "d", false, { over: () => { window.__l = __line(); } }).then((o) => [__l, o, __line()])'), [['above d'], 'bcadefg', []])
    check('... the lower half: below it', await ev('__drag("a", "d", true, { over: () => { window.__l = __line(); } }).then((o) => [__l, o])'), [['below d'], 'bcdaefg'])
    check('to the end: below the last name', await ev('__drag("a", "g", true)'), 'bcdefga')
    check('... or in the room under it', await ev('__drag("b", null, true, { over: () => { window.__l = __line(); } }).then((o) => [__l, o])'), [['below a'], 'cdefgab'])
    n = await ev('__steps().length')
    check('onto its own place, or beside it: nothing, and no step of Undo', await ev(f'(async () => [await __drag("d", "d", true), await __drag("d", "c", true), await __drag("d", "e", false), __steps().length - {n}])()'), ['cdefgab', 'cdefgab', 'cdefgab', 0])
    await ev('for (const u of __steps()) SM.app.undo()')
    check('Undo, step by step: as it was', await ev('__order()'), 'abcdefg')
    await click('b')
    await click('c', META)
    await click('f', META)
    check('several selected and one of them dragged: all of them, in their order', await ev('__drag("c", "e", true)'), 'adebcfg')
    check('... still selected, one step of Undo', await ev('[__sel(), __heads(), __steps()]'), ['bcf', 'bcf', ['Move Columns']])
    check('... onto one of themselves', await ev('__drag("b", "c", true)'), 'adebcfg')
    check('one that is not among the selected goes alone', await ev('__drag("a", "g", true).then((o) => [o, __sel()])'), ['debcfga', 'bcf'])
    await ev('SM.app.undo(); SM.app.undo()')
    check('Undo', await ev('__order()'), 'abcdefg')
    await ev('SM.app.redo()')
    check('Redo', await ev('__order()'), 'adebcfg')
    await ev('SM.app.undo(); SM.app.grid.colSel.clear(); SM.app.emit("columnselection", [])')
    r = await ev('''(async () => { const a = __li('a'), dt = new DataTransfer(); a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt })); const out = [JSON.parse(dt.getData(SM.launch.MIME)).length, dt.getData('text/plain')]; a.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      const c = __li('c').getBoundingClientRect(); L().dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer(), clientX: c.left + 9, clientY: c.top + 9 })); return [...out, __line()]; })()''')
    check('a drag carries the names, for a dialog\'s role; another thing dragged over the list is not taken', r, [1, 'a', []])


async def hand_click(page, hand, name, mods=0, **k):
    await hand.click(await page.ev(f'__name({name!r})'), mods, **k)


async def keyboard(page, hand):
    ev = page.ev
    await ev('P().colFilter.focus()')
    await hand.key('ArrowDown')
    check('the down arrow in the filter goes to the first column', await ev('[document.activeElement === L(), __sel(), __at()]'), [True, 'a', 'a'])
    await hand.key('ArrowDown')
    await hand.key('ArrowDown')
    check('the arrows go to a column and select it', await ev('[__sel(), __heads(), __at()]'), ['c', 'c', 'c'])
    await shot(page, 'colpanel-01-keyboard.png')
    await hand.key('ArrowDown', SHIFT)
    await hand.key('ArrowDown', SHIFT)
    check('with shift, a range', await ev('[__sel(), __at()]'), ['cde', 'e'])
    await hand.key('ArrowUp', SHIFT)
    check('... which gets shorter again', await ev('[__sel(), __at()]'), ['cd', 'd'])
    await hand.key('End')
    r = [await ev('__sel()')]
    await hand.key('Home')
    r.append(await ev('__sel()'))
    await hand.key('ArrowUp')
    r.append(await ev('__sel()'))
    await hand.key('PageDown')
    r.append(await ev('__sel()'))
    check('End, Home, no further than the first, and a page', r, ['g', 'a', 'a', 'g'])
    await hand.key('Home')
    await hand.key('ArrowDown', CTRL)
    await hand.key('ArrowDown', CTRL)
    r = [await ev('[__sel(), __at()]')]
    await hand.key(' ', code='Space')
    r.append(await ev('[__sel(), __at()]'))
    await hand.key(' ', code='Space')
    r.append(await ev('[__sel(), __at()]'))
    check('ctrl/⌘ and an arrow goes without selecting, Space adds and takes away', r, [['a', 'c'], ['ac', 'c'], ['a', 'c']])
    await hand.key('a', META, code='KeyA')
    r = [await ev('__sel()')]
    await hand.key('Escape')
    r.append(await ev('__sel()'))
    check('ctrl/⌘+A selects all, Escape none', r, ['abcdefg', ''])
    check('... the rows are left alone', await ev('T().selectedRows().length'), 0)

    # ---- moved by the keys
    await hand.key('Home')
    await hand.key('ArrowDown', SHIFT)
    n = await ev('__steps().length')
    for _ in range(3):
        await hand.key('ArrowDown', ALT)
    check('alt and an arrow moves the selected columns a place at a time', await ev('[__order(), __sel(), document.activeElement === L()]'), ['cdeabfg', 'ab', True])
    check('... a run of presses is one step of Undo', await ev(f'__steps().slice({n})'), ['Move Column'])
    await hand.key('ArrowUp', ALT)
    check('... and back', await ev('__order()'), 'cdabefg')
    await ev('SM.app.undo()')
    check('Undo takes the run back', await ev('__order()'), 'abcdefg')
    await hand.key('ArrowUp', ALT)
    check('at the top there is no further up, and no step for it', await ev(f'[__order(), __steps().length - {n}]'), ['abcdefg', 0])
    await hand.key('End')
    await hand.key('ArrowDown', ALT)
    check('... nor further down at the end', await ev(f'[__order(), __steps().length - {n}]'), ['abcdefg', 0])
    await hand_click(page, hand, 'a')
    await hand_click(page, hand, 'e', META)
    await hand.key('ArrowDown', ALT)
    check('columns apart come together below the last of them', await ev('__order()'), 'bcdfaeg')
    await ev('SM.app.undo()')

    # ---- Enter, the menu key, copy, Tab
    await hand_click(page, hand, 'b')
    await hand.key('Enter')
    check('Enter opens Column Info', await ev('__s(150).then(() => [...document.querySelectorAll(".sm-dialog h2")].map((h) => h.textContent))'), ['Column Info: b'])
    await hand.key('Escape')
    await ev('__s(100)')
    check('... and closed, the keyboard is in the list again', await ev('document.activeElement === L()'), True)
    r = await ev('''(async () => { const r = L().getBoundingClientRect(); L().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 0, clientX: r.left, clientY: r.top })); await __s(80); const m = document.querySelector('.sm-menu'), at = m && m.getBoundingClientRect(), li = __li('b').getBoundingClientRect(); return [m && m.querySelector('.sm-menu-head, .sm-head, div').textContent, !!m && at.top >= li.top && at.top < li.bottom + 60]; })()''')
    check('the menu key: the menu of the column it is at', r, ['b', True])
    await hand.key('Escape')
    check('... Escape: back in the list', await ev('[document.querySelectorAll(".sm-menu").length, document.activeElement === L()]'), [0, True])
    await hand_click(page, hand, 'd', META)
    r = await ev('''(() => { SM.app.grid.selectBlock(0, 5, 1, 5); L().focus(); const dt = new DataTransfer(); L().dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true })); return dt.getData('text/plain'); })()''')
    check('ctrl/⌘+C in the list: the selected columns with their names, whatever block the grid has', r, 'b\td\n2\t4\n3\t5\n-1\t-3')
    r = await ev('[L().tabIndex, [...L().querySelectorAll("button")].filter((b) => b.tabIndex >= 0).length]')
    check('the list is one stop of the Tab key', r, [0, 0])

    # ---- a filter
    await ev('(() => { const t = new SM.Table({ name: "Many", columns: ["x1", "y1", "x2", "y2", "x3"].map((name) => ({ name, dataType: "numeric", values: [1, 2] })) }); SM.app.addTable(t); const f = P().colFilter; f.value = "x"; f.dispatchEvent(new Event("input")); })()')
    await ev('P().colFilter.focus()')
    await hand.key('ArrowDown')
    await hand.key('End', SHIFT)
    check('with a filter, a range is of what is shown', await ev('[__sel(), SM.app.selectedColumns().map((c) => c.name)]'), ['x1x2x3', ['x1', 'x2', 'x3']])
    await hand.key('Escape')
    check('... a drag goes beside the name where it is let go', await ev('__drag("x1", "x2", true)'), 'y1x2x1y2x3')
    await ev('(() => { const f = P().colFilter; f.value = ""; f.dispatchEvent(new Event("input")); SM.app.undo(); })()')


async def buttons(page, hand):
    ev = page.ev
    await ev('SM.app.showTable(SM.app.tables.find((t) => t.name === "Letters").id); T().setValueLabels("c", { 1: "one" })')
    await hand.click(await ev('__mid(__li("c").querySelector(".sm-typebtn"))'))
    r = await ev('[...document.querySelectorAll(".sm-menu > button")].map((b) => b.querySelector(".sm-label").textContent)')
    check('the icon\'s menu', r, ['Continuous', 'Ordinal', 'Nominal'])
    await hand.key('ArrowDown')
    await hand.key('Enter')
    check('... by the keyboard: ordinal, the keyboard in the list then', await ev('[T().col("c").modelingType, document.activeElement === L(), __steps().slice(-1)]'), ['ordinal', True, ['Modeling Type']])
    await hand.click(await ev('__mid(__li("c").querySelector(".smc-star"))'))
    check('the star opens Column Info', await ev('__s(150).then(() => [...document.querySelectorAll(".sm-dialog h2")].map((h) => h.textContent))'), ['Column Info: c'])
    await hand.key('Escape')
    await ev('SM.app.undo()')
    check('Undo: continuous again, the labels still there', await ev('[T().col("c").modelingType, !!T().col("c").valueLabels]'), ['continuous', True])

    # ---- Cols > Reorder Columns
    r = await ev('''(async () => { const g = SM.app.grid, item = (n) => SM.app.colsMenuItems().find((x) => x.label === 'Reorder Columns').submenu().find((x) => x.label === n), out = [], n0 = __steps().length;
      const pick = (s) => { g.colSel.clear(); for (const n of s) g.colSel.add(T().col(n).id); };
      T().setType('b', { modelingType: 'nominal' }); T().setType('e', { modelingType: 'ordinal' });
      pick('ce'); item('Move Selected to First').action(); out.push(__order()); item('Move Selected to First').action(); out.push(__steps().length - n0);
      pick('ab'); item('Move Selected to Last').action(); out.push(__order()); item('Reverse Order').action(); out.push(__order()); item('Sort by Name').action(); out.push(__order()); item('Sort by Name').action(); item('Sort by Modeling Type').action(); out.push(__order(), __steps().length - n0);
      while (__steps().length > n0) SM.app.undo(); out.push(__order()); return out; })()''')
    check('Cols > Reorder Columns: first, last, reversed, by name, by type; what is so already is no step; Undo', r, ['ceabdfg', 1, 'cedfgab', 'bagfdec', 'abcdefg', 'acdfebg', 5, 'abcdefg'])


async def many(page):
    r = await page.ev('''(async () => { const n = 5000; SM.app.addTable(new SM.Table({ name: 'wide', columns: Array.from({ length: n }, (_, k) => ({ name: `gene ${k}`, dataType: 'numeric', values: [1, 2, 3] })) })); await __s(400);
      const same = L().children[4000]; let made = 0; const o = new MutationObserver((l) => { for (const m of l) made += m.addedNodes.length; }); o.observe(L(), { childList: true, subtree: true });
      same.querySelector('.sm-colname').click(); L().children[4004].querySelector('.sm-colname').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })); await __s(50); o.disconnect();
      const out = [L().children.length, made, SM.app.selectedColumns().length, __count(), same.isConnected]; SM.app.closeTable(T()); return out; })()''', timeout=60)
    check('five thousand columns: a click marks, nothing is drawn anew', r, [5000, 0, 5, '5/5000', True])


async def main():
    page = await open_page(BASE + '/smui.html')
    await started(page)
    hand = Hand(page)
    await pointer(page, hand)
    await keyboard(page, hand)
    await buttons(page, hand)
    await many(page)
    await page.ev("[...document.querySelectorAll('.sm-panel-cols .info-btn')][0].click()")
    r = await page.ev("__s(200).then(() => { const p = document.querySelector('.info-panel').textContent; return ['Drag names', 'alt', 'Space'].map((x) => p.includes(x)); })")
    check('the (i) tells of the drag and of the keys', r, [True, True, True])
    check('no script errors, nothing on the console', (page.errors, page.console), ([], []))
    await page.close()

    # ---- by touch, on a phone in the dark theme
    page = await open_page(BASE + '/smui.html', width=390, height=844, dark=True)
    await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True}, session=page.sid)
    await page.call('Emulation.setTouchEmulationEnabled', {'enabled': True}, session=page.sid)
    await started(page)
    await page.ev("__made(); SM.app.host.classList.add('side-open'); __s(300)")

    async def touch(kind, at=None):
        await page.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if at is None else [{'x': at[0], 'y': at[1]}]}, session=page.sid)
    if ENGINE == 'chrome':      # (a finger that holds and moves is not to be had in the other)
        a, b = await page.ev('[__name("a"), __mid(__li("d"), 0.3, 0.8)]')
        await touch('touchStart', a)
        await asyncio.sleep(0.5)
        await touch('touchMove', [a[0], (a[1] + b[1]) / 2])
        await touch('touchMove', b)
        await asyncio.sleep(0.1)
        line = await page.ev('__line()')
        await shot(page, 'colpanel-02-touch.png')
        await touch('touchEnd')
        check('by touch: held, dragged below d, and let go', [line, await page.ev('__s(100).then(__order)')], [['below d'], 'bcdaefg'])
    check('no script errors, nothing on the console (a phone)', (page.errors, page.console), ([], []))
    await page.close()


asyncio.run(main())
sys.exit(check.done())

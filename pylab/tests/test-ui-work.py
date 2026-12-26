#!/usr/bin/env python3
"""pylab.html in a real browser: the work done with variables, files and
programs beyond typing commands.

- grid: a variable in the Variables view: cells chosen by mouse and keys,
  typed in, taken back, copied to and pasted from a spreadsheet (a stand-in
  for the clipboard: the computer's own is never touched).
- rows: rows and columns put in and out, sorted, transposed, a part as a
  variable of its own, a chart of it; variables of more rows and columns
  than are drawn, and than a browser scrolls.
- kinds: pages of arrays of three dimensions, logicals, integers, text,
  cell arrays, tables and structs.
- late: what Python is asked for a cell answered late, as while it
  calculates: what was typed, chosen, pasted or cut meanwhile stands.
- files: nothing is written over unasked (Save As, a rename, a new or
  renamed variable, a saved workspace), what is downloaded is what the
  Editor shows, several files are closed with one question, a renamed
  folder keeps its files' breakpoints; dialogs and the keyboard.
- checks: what the code checker found marked in the Editor's text, its
  message under the mouse and by F8, put right by a button or Alt+Enter;
  marks and breakpoints that stay with their lines; a name's value under
  the mouse, in a script and where the debugger has stopped.
- session: the workspace kept: back when the page is loaded again, offered
  by a link after a restart of Python (out of a calculation that does not
  stop), whatever has been made since, and at a later visit, gone once
  cleared or turned off.
- views: Go To's sections and functions, to where a name is defined and
  back; Find Files, a text in the programs and text files of a folder;
  Run and Time, a program's functions and lines with their times.
- panels: Command History, its latest command in view, filtered; the
  Workspace's columns, keys and cells pasted into it; several files chosen,
  moved and deleted in the Current Folder; Details; what is selected in the
  Command Window run; how long a program took; figures placed and tiled.
- typing: brackets and quotes in pairs in the Editor; how the function
  being called is called, in the Editor and the Command Window.
- debug: the functions running while a program is stopped, each with its
  workspace (dbup, dbdown); Stop on Errors.
- publish: a script run and written as a page: its text, code, output and
  figures, an error in it, shown in a tab where nothing of it can run.
- import: a text file or a spreadsheet shown as it would be read, what the
  file cannot say itself chosen, and brought in by the command shown.
- tabs: more files open than their row holds: the list of them, the wheel.
- labels: the texts of a figure with their commands: Greek letters, bold and
  italics to the end of a group, colours, sizes; ticks and xline's label.
- phone: at a phone's width: what is opened is brought into view, cells by
  taps, windows no wider than the screen.
- start: a file dropped and a command given in the page's first moment.

Start a server on the repository root and headless Chrome as README.md
says, on PYLAB_HTTP_PORT and PYLAB_CDP_PORT (defaults 8811 and 9311), then

    python3 pylab/tests/test-ui-work.py               # every section
    python3 pylab/tests/test-ui-work.py grid files    # the ones named
    python3 pylab/tests/test-ui-work.py --jobs 3      # three at a time

Each section has a tab and a storage of its own, so sections can run side
by side. Exit status 0 when every check passes.
"""
import asyncio
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cdp  # noqa: E402

# the keys, the presses and the page's helpers (T) of the desktop's suite
_spec = importlib.util.spec_from_file_location('desk', os.path.join(HERE, 'test-ui-desk.py'))
D = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(D)
check, until, idle, command, vkey, typed, SHIFT = D.check, D.until, D.idle, D.command, D.vkey, D.typed, D.SHIFT
MOD = 4 if sys.platform == 'darwin' else 2       # ⌘ or Ctrl

# The clipboard's stand-in, and what the sections of this suite share, in the page: W.
MORE = r"""(() => {
  window.W = {
    clip: '',
    // the variable shown, its view and its grid
    vv: () => PL.app.current && PL.app.current.vv,
    g: () => PL.app.current.vv.grid,
    async open(name) {
      PL.app.openVariable(name);
      for (let i = 0; i < 100; i++) { await T.wait(30); const v = W.vv(); if (v && v.name === name && v.meta && (v.meta.error || v.kind)) break; }
      await T.frames();
      W.vv().focus();
      return 1;
    },
    // the cells drawn, as rows of texts, without the heads; heads(): the columns' heads
    cells(n = 99, m = 99) { return [...W.vv().body.querySelectorAll('tbody tr')].slice(0, n).map((r) => [...r.cells].slice(1, m + 1).map((c) => c.textContent)); },
    heads() { return [...W.vv().body.querySelectorAll('thead th')].slice(1).map((c) => c.textContent); },
    // the cells drawn that are the variable's own
    own() { return [...W.vv().body.querySelectorAll('tbody tr')].map((r) => [...r.cells].slice(1).filter((c) => !c.classList.contains('o')).map((c) => c.textContent)).filter((r) => r.length); },
    // the middle of a cell on the screen (r -1: a column's head, c -1: a row's)
    at(r, c) {
      const g = W.g(), b = g.view.getBoundingClientRect();
      const x = c < 0 ? g.head() / 2 : g.head() + g.x(c) - g.x(g.left) - g.dx + g.width(c) / 2;
      const y = r < 0 ? g.H / 2 : g.H + (r - g.top) * g.H - g.dy + g.H / 2;
      return [b.left + x, b.top + y];
    },
    sel() { const s = W.g().sel(); return [s.r0, s.r1, s.c0, s.c1]; },
    active() { const a = W.g().at; return [a.r, a.c]; },
    ws(name) { const r = PL.app.ws.rows.find((x) => x.name === name); return r ? [r.value, r.size, r.class] : null; },
    note() { const n = W.vv().note; return n.hidden ? '' : n.textContent; },
    // a text pasted as the keyboard's paste brings it
    // (Firefox leaves clipboardData out of an event that a script makes)
    paste(text, at = document.activeElement) {
      const d = new DataTransfer(), e = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
      d.setData('text/plain', text);
      Object.defineProperty(e, 'clipboardData', { value: d });
      at.dispatchEvent(e);
      return 1;
    },
    button(label) { const b = [...W.vv().bar.querySelectorAll('button')].find((x) => x.textContent === label || x.title.startsWith(label)); if (!b || b.hidden || b.disabled) return false; b.click(); return true; },
    menu() { return [...document.querySelectorAll('.pl-menu [role^=menuitem]')].map((b) => b.querySelector('span:not(.chk)').textContent); },
    pick(start) { const b = [...document.querySelectorAll('.pl-menu [role^=menuitem]')].find((x) => x.textContent.replace(/^✓/, '').startsWith(start)); if (!b || b.disabled) return false; b.click(); return true; },
  };
  const c = {
    async write(items) { W.clip = await (await items[0].getType('text/plain')).text(); },
    async writeText(t) { W.clip = t; },
    async readText() { return W.clip; },
  };
  Object.defineProperty(navigator, 'clipboard', { value: c, configurable: true });
  return 1;
})()"""


async def fresh(**how):
    page = await D.fresh(**how)
    await page.ev(MORE)
    return page


async def reload(page):
    state = await D.reload(page)
    await page.ev(MORE)
    return state


async def settle(page, secs=0.25):
    """The engine's answers in and drawn."""
    await idle(page)
    await asyncio.sleep(secs)


async def key(page, name, modifiers=0):
    code = {'ArrowLeft': 37, 'ArrowUp': 38, 'ArrowRight': 39, 'ArrowDown': 40, 'Enter': 13, 'Tab': 9, 'Escape': 27, 'Delete': 46, 'Backspace': 8, 'Home': 36, 'End': 35,
            'PageUp': 33, 'PageDown': 34, 'F1': 112, 'F2': 113, 'F5': 116, 'F8': 119, 'F9': 120, 'F10': 121}.get(name)
    if code:
        await vkey(page, name, name, code, '\r' if name == 'Enter' else '', modifiers)
    else:
        await vkey(page, name, f'Key{name.upper()}', ord(name.upper()), '', modifiers)


async def letters(page, text):
    """A text typed letter by letter, as keys give it."""
    for ch in text:
        for kind in ('keyDown', 'keyUp'):
            await page.call('Input.dispatchKeyEvent', {'type': kind, 'key': ch, 'text': ch if kind == 'keyDown' else '', 'windowsVirtualKeyCode': ord(ch.upper()) if ch.isalnum() else 0}, session=page.sid)


async def dead(page, sign, then, text, before=None):
    """A dead key and the one after it, as a browser has them on a Mac: the first shows its sign as one still being put together, the second is the input
    method's (229), and what the two make comes at once. (`before` is what is shown between them, when that is more than the sign.)"""
    async def taken(name):
        for kind in ('rawKeyDown', 'keyUp'):
            await page.call('Input.dispatchKeyEvent', {'type': kind, 'key': name, 'code': 'KeyA', 'windowsVirtualKeyCode': 229}, session=page.sid)
            if kind == 'rawKeyDown':
                yield
    async for _ in taken('Dead'):
        await page.call('Input.imeSetComposition', {'text': before or sign, 'selectionStart': len(before or sign), 'selectionEnd': len(before or sign)}, session=page.sid)
    async for _ in taken(then):
        await page.call('Input.insertText', {'text': text}, session=page.sid)
    await asyncio.sleep(0.15)


async def on(page, r, c, clicks=1, modifiers=0, button='left'):
    x, y = await page.ev(f'W.at({r}, {c})')
    await page.mouse('mouseMoved', x, y)
    await page.ev("window.__downs = []; window.__down = window.__down || (addEventListener('pointerdown', (e) => __downs.push(e.timeStamp), true), 1)")
    for _ in range(5):
        for k in range(1, clicks + 1):
            await page.mouse('mousePressed', x, y, button=button, clicks=k, modifiers=modifiers)
            await page.mouse('mouseReleased', x, y, button=button, clicks=k, modifiers=modifiers)
        # (two presses half a second apart, on a busy computer, are no double press: once more)
        if clicks == 1 or await until(page, '__downs.length % 2 ? null : [__downs.at(-1) - __downs.at(-2)]', 2) is None or await page.ev('__downs.at(-1) - __downs.at(-2) < 495'):
            return
        await asyncio.sleep(0.6)


async def value(page, expr):
    """What an expression of the language is worth, as mat2str writes it."""
    await page.ev(f"PL.app.runCommand({json.dumps(f'zzv = {expr};')}, {{ silent: true }}).then(() => 1)")
    v = await page.ev("PL.engine.call('var_text', 'zzv', JSON.stringify({ r0: 0, r1: 1e6, c0: 0, c1: 1e6 })).then((r) => r.text)")
    await page.ev("PL.app.runCommand('clear zzv', { silent: true }).then(() => 1)")
    return v


# ---- grid --------------------------------------------------------------------------------------------
async def sec_grid():
    page = await fresh()
    try:
        await command(page, 'A = magic(4)/7;')
        await page.ev("W.open('A')")
        check('grid: a matrix as it is, five digits a cell', await page.ev('W.own()'),
              [['2.2857', '0.28571', '0.42857', '1.8571'], ['0.71429', '1.5714', '1.4286', '1.1429'], ['1.2857', '1', '0.85714', '1.7143'], ['0.57143', '2', '2.1429', '0.14286']])
        check('grid: the rows and columns numbered', (await page.ev('W.heads().slice(0, 4)'), await page.ev("[...W.vv().body.querySelectorAll('tbody td.rh')].slice(0, 4).map((x) => x.textContent)")), (['1', '2', '3', '4'],) * 2)
        check('grid: the first cell whole, in the line over the cells', await until(page, "W.vv().whole.value === '2.2857142857142856' && W.vv().where.textContent === '(1, 1)'", 5), True)

        # the mouse and the keyboard
        await on(page, 1, 1)
        check('grid: a click takes a cell', (await page.ev('W.active()'), await page.ev('W.sel()')), ([1, 1], [1, 2, 1, 2]))
        await key(page, 'ArrowRight')
        await key(page, 'ArrowDown', SHIFT)
        await key(page, 'ArrowRight', SHIFT)
        check('grid: arrows move, with Shift they select', await page.ev('W.sel()'), [1, 3, 2, 4])
        check('grid: what the selection adds up to', await until(page, "W.vv().sums.textContent.startsWith('4') && W.vv().sums.textContent.replace(/\\s+/g, ' ')", 5), '4 cells sum 5.1429 mean 1.2857 min 0.85714 max 1.7143')
        await on(page, 0, 0)
        await on(page, 2, 1, modifiers=SHIFT)
        check('grid: a click with Shift selects to there', await page.ev('W.sel()'), [0, 3, 0, 2])
        x0, y0 = await page.ev('W.at(1, 0)')
        x1, y1 = await page.ev('W.at(3, 2)')
        await page.mouse('mouseMoved', x0, y0)
        await page.mouse('mousePressed', x0, y0)
        for k in range(1, 5):
            await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x0 + (x1 - x0) * k / 4, 'y': y0 + (y1 - y0) * k / 4, 'button': 'left', 'buttons': 1}, session=page.sid)
        await page.mouse('mouseReleased', x1, y1)
        check('grid: a drag selects', await page.ev('W.sel()'), [1, 4, 0, 3])
        await on(page, -1, 2)
        check('grid: a press on a column\'s head selects it', (await page.ev('W.sel()'), await page.ev("W.vv().expression()")), ([0, 4, 2, 3], 'A(:,3)'))
        await on(page, 1, -1)
        check('grid: on a row\'s, that', (await page.ev('W.sel()'), await page.ev("W.vv().expression()")), ([1, 2, 0, 4], 'A(2,:)'))
        await on(page, -1, -1)
        check('grid: on the corner, all of it', await page.ev("W.vv().expression()"), 'A')
        await on(page, 3, 3)
        await key(page, 'Home', MOD)
        check('grid: Home with the command key goes to the first cell', await page.ev('W.active()'), [0, 0])
        await key(page, 'ArrowDown', MOD)
        check('grid: an arrow with it to the last row of the variable', await page.ev('W.active()'), [3, 0])

        # typing
        await on(page, 0, 0)
        await letters(page, '3,14')
        check('grid: a letter begins the edit in the cell', await page.ev("[W.g().editing, W.g().ta.value, W.vv().whole.value]"), [True, '3,14', '3,14'])
        await key(page, 'Enter')
        await settle(page)
        check('grid: Enter takes it, a decimal comma as a point, and goes down', (await value(page, 'A(1,1)'), await page.ev('W.active()')), ('3.14', [1, 0]))
        await letters(page, '1/4')
        await key(page, 'Tab')
        await letters(page, '9')
        await key(page, 'Escape')
        await settle(page)
        check('grid: an expression is worked out; Tab goes right; Escape leaves the cell as it was', (await value(page, 'A(2,1:2)'), await page.ev('W.active()')), ('0.25\t1.5714285714285714', [1, 1]))
        await key(page, 'F2')
        await until(page, 'W.g().editing', 5)
        check('grid: F2 has the number with every digit', await page.ev('W.g().ta.value'), '1.5714285714285714')
        await key(page, 'Enter')
        await settle(page)
        check('grid: entered as it was, it is the same number', await value(page, 'A(2,2) == 11/7'), '1')
        await on(page, 5, 4)
        await letters(page, '8')
        await key(page, 'Enter')
        await settle(page)
        check('grid: a number typed past the edge makes the variable grow, zeros between', (await value(page, 'size(A)'), await value(page, 'A(6,5)'), await value(page, 'A(5,5)')), ('6\t5', '8', '0'))
        check('grid: the Workspace has its new size', await page.ev("W.ws('A')"), ['6×5 double', '6×5', 'double'])
        await on(page, 0, 1)
        await letters(page, 'nonsense')
        await key(page, 'Enter')
        await settle(page)
        check('grid: what is no number is refused and said', (await page.ev('W.note()'), await value(page, 'A(1,2) == 2/7')), ("Unrecognized function or variable 'nonsense'.", '1'))
        # undo
        await on(page, 0, 0)
        for _ in range(4):
            await key(page, 'z', MOD)
            await settle(page, 0.1)
        check('grid: the changes taken back one by one, to the first', (await value(page, 'size(A)'), await value(page, 'isequal(A, magic(4)/7)')), ('4\t4', '1'))
        check('grid: and no further', await page.ev('W.vv().bUndo.disabled'), True)
        await key(page, 'z', MOD | SHIFT)
        await settle(page)
        check('grid: and made again', await value(page, 'A(1,1)'), '3.14')
        await command(page, 'A(1,1) = 0;')
        await settle(page)
        check('grid: a program that changed the variable: its new value shown, and nothing to take back', (await page.ev("W.own()[0][0]"), await page.ev('[W.vv().bUndo.disabled, W.vv().bRedo.disabled]')), ('0', [True, True]))

        # copied and pasted
        await on(page, 0, 0)
        await on(page, 1, 1, modifiers=SHIFT)
        await key(page, 'c', MOD)
        got = await until(page, 'W.clip', 5)
        check('grid: copied for a spreadsheet, every digit there', got, '0\t0.2857142857142857\n0.7142857142857143\t1.5714285714285714')
        await page.ev("W.vv().comma = true; W.clip = ''; 1")
        await key(page, 'c', MOD)
        check('grid: with decimal commas when asked for', await until(page, 'W.clip', 5), '0\t0,2857142857142857\n0,7142857142857143\t1,5714285714285714')
        await page.ev("W.vv().comma = false; W.clip = ''; W.button('Copy ▾'); W.pick('Copy as code')")
        check('grid: as code', await until(page, 'W.clip', 5), '[0 0.2857142857142857; 0.7142857142857143 1.5714285714285714]')
        await on(page, 2, 2)
        await page.ev("W.paste('1,5\\t2,25\\r\\n-3\\t1 000,5\\r\\n')")
        await settle(page)
        check('grid: pasted from a spreadsheet with decimal commas', (await value(page, 'A(3:4,3:4)'), await page.ev('W.sel()')), ('1.5\t2.25\n-3\t1000.5', [2, 4, 2, 4]))
        await on(page, 3, 3)
        await page.ev("W.paste('1.5\\tx\\n2\\t')")
        await settle(page)
        check('grid: pasted over the edge it grows; what is no number is NaN, and said', (await value(page, 'A(4:5,4:5)'), await page.ev('W.note()')), ('1.5\tNaN\n2\tNaN', '1 of the 4 cells pasted is no number: NaN there.'))
        await key(page, 'z', MOD)
        await settle(page)
        await on(page, 0, 0)
        await on(page, 1, 1, modifiers=SHIFT)
        await page.ev("W.paste('7')")
        await settle(page)
        check('grid: one cell pasted over several fills them', await value(page, 'A(1:2,1:3)'), '7\t7\t0.42857142857142855\n7\t7\t1.4285714285714286')
        await key(page, 'Delete')
        await settle(page)
        check('grid: Delete empties the selected cells', await value(page, 'A(1:2,1:2)'), '0\t0\n0\t0')
        await page.ev("W.clip = ''")
        await on(page, 2, 0)
        await key(page, 'x', MOD)
        await until(page, 'W.clip', 5)
        await settle(page)
        check('grid: cut: copied, then emptied', (await page.ev('W.clip'), await value(page, 'A(3,1)')), ('1.2857142857142858', '0'))

    finally:
        await D.leave(page, 'grid')


# ---- rows ---------------------------------------------------------------------------------------------
async def sec_rows():
    page = await fresh()
    try:
        await command(page, "big = reshape(1:300000, 100000, 3); wide = zeros(2, 5000); wide(2, 4321) = 7; tall = zeros(3e6, 1, 'int8'); tall(end) = 9; M = magic(4);")
        await page.ev("W.open('M')")
        await on(page, 1, 1)
        await on(page, 2, 1, modifiers=SHIFT)
        await page.ev("W.button('Insert ▾')")
        check('rows: Insert offers rows and columns, as many as are selected', await page.ev('W.menu()'), ['Insert 2 rows above', 'Insert 2 rows below', 'Insert column to the left', 'Insert column to the right'])
        await page.ev("W.pick('Insert 2 rows above')")
        await settle(page)
        check('rows: two rows put in', await value(page, 'M(:,1)'), '16\n0\n0\n5\n9\n4')
        await page.ev("W.button('Delete ▾')")
        check('rows: Delete names what it takes', await page.ev('W.menu()'), ['Delete rows 2 to 3', 'Delete column 2', 'Empty the selected cells'])
        await page.ev("W.pick('Delete rows')")
        await settle(page)
        check('rows: and takes it', await value(page, 'isequal(M, magic(4))'), '1')
        await on(page, 0, 2)
        await page.ev("W.button('Sort ▾')")
        check('rows: Sort names its column', await page.ev('W.menu()'), ['Sort by column 3, smallest first', 'Sort by column 3, largest first'])
        await page.ev("W.pick('Sort by column 3, largest')")
        await settle(page)
        check('rows: the rows in that order', await value(page, "M(:,3)'"), '15\t10\t6\t3')
        await page.ev("W.button('Transpose')")
        await settle(page)
        check('rows: transposed', await value(page, 'M(3,:)'), '15\t10\t6\t3')
        await on(page, 0, 0)
        await on(page, 1, 1, modifiers=SHIFT)
        await page.ev("W.button('New variable')")
        await until(page, "PL.app.current.key === 'var:M1'", 5)
        check('rows: the selection as a variable of its own, which opens', (await page.ev('PL.app.current.key'), await value(page, 'isequal(M1, M(1:2,1:2))')), ('var:M1', '1'))
        await page.ev("W.open('M')")
        await on(page, -1, 1)
        await on(page, 1, 1, button='right')
        menu = await page.ev('W.menu()')
        check('rows: the menu of a right-click inside the selection keeps it', (await page.ev('W.sel()'), 'Delete column 2' in menu and 'New variable from the selected cells' in menu and 'Copy' in menu), ([0, 4, 1, 2], True))
        await page.ev("W.pick('Plot the selected cells')")
        await settle(page, 0.5)
        check('rows: a chart of it: the command that draws it in the Command Window', 'plot(M(:,2))' in (await page.ev(D.OUTPUT))[-200:], True)
        check('rows: and a figure', await page.ev('PL.app.figures.wins.size'), 1)
        await command(page, 'close all')

        # variables larger than the view, than the browser scrolls
        await page.ev("W.open('big')")
        check('rows: a hundred thousand rows: only those in view drawn', (await page.ev('W.own()[0]'), await page.ev("W.vv().body.querySelectorAll('td').length < 1500")), (['1', '100001', '200001'], True))
        await page.ev("W.g().el.scrollTop = 1e9; 1")
        await settle(page, 0.4)
        last = await until(page, "(() => { const c = W.own(); const l = c[c.length - 1]; return l && l[0] === '100000' && l; })()", 6)
        check('rows: scrolled to the end, its last row', last, ['100000', '200000', '300000'])
        await key(page, 'Home', MOD)
        await key(page, 'PageDown')
        n = await page.ev('W.g().fullRows() - 1')
        check('rows: Page Down goes a view down, in view', (await page.ev('W.active()'), await page.ev(f'W.g().top <= {n} && {n} < W.g().top + W.g().fullRows()')), ([n, 0], True))
        await page.ev("W.open('tall')")
        await key(page, 'ArrowDown', MOD)
        check('rows: three million rows, more than a browser scrolls: the last one', await until(page, "W.active()[0] === 2999999 && (() => { const c = W.own(); return c.length && c[c.length - 1][0] === '9'; })()", 6), True)
        await key(page, 'Home', MOD)
        x, y = await page.ev('W.at(3, 0)')
        await page.call('Input.dispatchMouseEvent', {'type': 'mouseWheel', 'x': x, 'y': y, 'deltaX': 0, 'deltaY': 100}, session=page.sid)
        await asyncio.sleep(0.3)
        check('rows: and the wheel goes by a few rows in it', 1 <= await page.ev('W.g().top') <= 12, True) or print('   ', await page.ev('W.g().top'))
        await page.ev("W.open('wide')")
        await page.ev("W.g().select(1, 4320); W.g().reveal(1, 4320); W.g().draw(); 1")
        check('rows: five thousand columns: the 4321st', await until(page, "W.vv().whole.value === '7' && W.heads().includes('4321')", 6), True)

    finally:
        await D.leave(page, 'rows')


# ---- kinds --------------------------------------------------------------------------------------------
async def sec_kinds():
    page = await fresh()
    try:
        await command(page, "B = reshape(1:24, 2, 3, 4); b = true(2, 2); i8 = int8([1 2; 3 4]); st = [\"one\" \"two\"]; c = {1, 'x'; [1 2 3], {}}; txt = 'good day'; M = 1;"
                            " T = table([3; 1; 2], {'c'; 'a'; 'b'}, 'VariableNames', {'n', 'word'}); s = struct('k', 1, 'nm', 'bo', 'data', magic(3));")
        # pages, logicals, integers
        await page.ev("W.open('B')")
        check('kinds: an array of three dimensions by its pages', (await page.ev('W.own()'), await page.ev("W.vv().pager.textContent")), ([['1', '3', '5'], ['2', '4', '6']], 'pageof 4'))
        await page.ev("(() => { const i = W.vv().pager.querySelector('input'); i.value = '3'; i.dispatchEvent(new Event('change')); return 1; })()")
        check('kinds: the third page', await until(page, "W.own()[0][0] === '13' && W.own()", 5), [['13', '15', '17'], ['14', '16', '18']])
        await on(page, 1, 2)
        check('kinds: a cell named with its page', await page.ev("[W.vv().where.textContent, W.vv().expression()]"), ['(2, 3, 3)', 'B(2,3,3)'])
        await letters(page, '-1')
        await key(page, 'Enter')
        await settle(page)
        check('kinds: typed in, on that page alone', (await value(page, 'B(2,3,3)'), await value(page, 'sum(B(:) ~= (1:24)\')')), ('-1', '1'))
        await page.ev("W.open('b')")
        await letters(page, '0')
        await key(page, 'Enter')
        await settle(page)
        check('kinds: 0 typed in a logical array keeps it logical', await value(page, "[islogical(b) b(1,1) b(1,2)]"), '1\t0\t1')
        await page.ev("W.open('i8')")
        check('kinds: integers as they are', await page.ev('W.own()'), [['1', '2'], ['3', '4']])

        # text, cells, tables, structs
        await page.ev("W.open('txt')")
        check('kinds: a text as one cell', await page.ev('W.own()'), [['good day']])
        await key(page, 'F2')
        await until(page, 'W.g().editing', 5)
        await typed(page, 'evening')
        await key(page, 'Enter')
        await settle(page)
        check('kinds: and typed as one', await value(page, 'txt'), 'evening')
        await page.ev("W.open('st')")
        await on(page, 0, 1)
        await letters(page, 'a, b')
        await key(page, 'Enter')
        await settle(page)
        check('kinds: a string array takes what is typed as it is', await value(page, 'st'), 'one\ta, b')
        await page.ev("W.open('c')")
        check('kinds: a cell array', await page.ev('W.own()'), [['[1]', "'x'"], ['[1 2 3]', '0×0 cell']])
        await on(page, 0, 0)
        await letters(page, '2,5')
        await key(page, 'Tab')
        await letters(page, 'word')
        await key(page, 'Enter')
        await settle(page)
        check('kinds: a number typed in one is a number, other letters are text', (await value(page, 'class(c{1,1})'), await value(page, 'c{1,1}'), await value(page, 'c{1,2}')), ('double', '2.5', 'word'))
        await on(page, 1, 0, clicks=2)
        check('kinds: a cell with more than one value opens', await until(page, "PL.app.current.key === 'var:c{2,1}' && W.vv().grid && W.own()", 6), [['1', '2', '3']])
        await on(page, 0, 0)
        await letters(page, '10')
        await key(page, 'Enter')
        await settle(page)
        check('kinds: and what is typed there is in the cell array', await value(page, 'c{2,1}'), '10\t2\t3')
        await page.ev("W.open('T')")
        check('kinds: a table: its variables with their classes over its rows', (await page.ev('W.heads()'), await page.ev('W.own()')), (['n, double', 'word, cell'], [['3', 'c'], ['1', 'a'], ['2', 'b']]))
        await on(page, 0, 1)
        await page.ev("W.button('Sort ▾')")
        check('kinds: sorted by a variable, by its name', await page.ev("W.pick('Sort by word, smallest first')"), True)
        await settle(page)
        check('kinds: the rows go together', await page.ev('W.own()'), [['1', 'a'], ['2', 'b'], ['3', 'c']])
        await on(page, 1, 0)
        await letters(page, '22')
        await key(page, 'Enter')
        await settle(page)
        check('kinds: a table\'s cell typed in', await value(page, "T.n'"), '1\t22\t3')
        await on(page, -1, 1, clicks=2)
        check('kinds: two presses on a variable\'s head open it', await until(page, "PL.app.current.key === 'var:T.word'", 6), True)
        await page.ev("W.open('s')")
        rows = "[...W.vv().body.querySelectorAll('tbody tr')].map((r) => [...r.cells].map((c) => c.textContent))"
        check('kinds: a struct as its fields', await page.ev(rows), [['k', '1', '1×1', 'double'], ['nm', "'bo'", '1×2', 'char'], ['data', '[3×3 double]', '3×3', 'double']])
        await page.ev("W.vv().body.querySelectorAll('tbody tr')[1].cells[1].dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 1")
        check('kinds: a field with one value is changed there', await until(page, "(() => { const i = W.vv().body.querySelector('td input'); return i && i.value; })()", 5), 'bo')
        await typed(page, 'eva')
        await key(page, 'Enter')
        await settle(page)
        check('kinds: as typed', (await value(page, 's.nm'), await page.ev(rows + '[1][1]')), ('eva', "'eva'"))
        await page.ev("W.vv().body.querySelector('tbody td.open').click(); 1")
        check('kinds: a field with more opens', await until(page, "PL.app.current.key === 'var:s.data' && W.vv().grid && W.own().length", 6), 3)
        # a program that runs, a variable that goes
        await page.ev("W.open('M')")
        await page.ev("PL.app.runCommand('pause(1.5)', { silent: true }); 1")
        await asyncio.sleep(0.4)
        await on(page, 0, 0)
        await letters(page, '5')
        await key(page, 'Enter')
        await asyncio.sleep(0.3)
        check('kinds: while a program runs a variable is not changed, and it says why', await page.ev('W.note()'), 'A program is running: the variable can be changed when it has ended.')
        await idle(page)
        await command(page, 'clear M')
        check('kinds: a variable cleared: its tab says so', await until(page, "/Unrecognized function or variable 'M'/.test(W.vv().body.textContent)", 6), True)
    finally:
        await D.leave(page, 'kinds')


# ---- late ---------------------------------------------------------------------------------------------
# Python answers when the calculation it is at is done. Here W.hold('var_cell') keeps the answers to that question back, and W.go() lets them go.
HOLD = r"""(() => {
  const call = PL.engine.call.bind(PL.engine);
  let what = null, held = [];
  PL.engine.call = (fn, ...a) => { const p = call(fn, ...a); return fn === what ? new Promise((ok, no) => held.push(() => p.then(ok, no))) : p; };
  W.hold = (fn) => { what = fn; return 1; };
  // -> how many were held, once the page has taken them in (they are answered in the order they were asked)
  W.go = async () => { what = null; const h = held; held = []; h.forEach((f) => f()); await call('var_cell', 'A', 0, 0); await T.wait(50); await T.frames(); return h.length; };
  return 1;
})()"""


async def sec_late():
    page = await fresh()
    try:
        await command(page, "A = [8 1 6; 3 5 7; 4 9 2]; P = magic(4)/7; B = reshape(1:8, 2, 2, 2); s = struct('k', 1, 'nm', 'bo');")
        await page.ev(HOLD)

        async def asked(how='F2'):
            """The cell (2, 2) is to be changed, by F2 or two presses, and its text is on its way. (Another is chosen first, so that a press is the first of its own.)"""
            await on(page, 0, 2)
            if how == 'F2':
                await on(page, 1, 1)
            await page.ev("W.hold('var_cell')")
            await (key(page, 'F2') if how == 'F2' else on(page, 1, 1, clicks=2))

        async def come():
            """The text has come: whether the cell is typed in, and what stands there."""
            n = await page.ev('W.go()')
            return await page.ev('[W.g().editing, W.g().ta.value]') if n else 'nothing was held'

        async def press(where):
            x, y = await page.ev(f'(() => {{ const b = {where}.getBoundingClientRect(); return [b.right - 8, b.top + b.height / 2]; }})()')
            await page.click(x, y)

        # typing in the cell
        await page.ev("W.open('A')")
        got = []
        for how, put in (('F2', letters), ('two presses', letters), ('F2', typed)):       # (typed: put in without a key, as what is dictated)
            await asked(how)
            await put(page, '12')
            got.append(await come())
            if len(got) < 3:
                await key(page, 'Escape')
        check('late: a number typed before the text of the cell is here stands', got, [[True, '12']] * 3)
        await key(page, 'Enter')
        await settle(page)
        check('late: and is entered', await value(page, 'A(2,2)'), '12')
        await asked()
        check('late: with nothing typed the text comes, all of it selected', (await come(), await page.ev('[W.g().ta.selectionStart, W.g().ta.selectionEnd]')), ([True, '12'], [0, 2]))
        await key(page, 'Escape')
        got = []
        for then in (['Escape'], ['7', 'Escape'], ['ArrowDown', 'ArrowUp']):
            await asked()
            for k in then:
                await (letters(page, k) if len(k) == 1 else key(page, k))
            got.append(await come())
        check('late: Escape calls it off, with a letter typed or none, and so does going to another cell, though one comes back', got, [[False, '']] * 3)
        await asked()
        await press('PL.app.cmd.ta')
        await letters(page, 'q =')
        got = await come()
        await letters(page, ' 3')
        check('late: who has gone on to the Command Window types on there', (got, await page.ev('PL.app.cmd.ta.value')), ([False, ''], 'q = 3'))
        await page.ev("PL.app.cmd.setLine(''); 1")
        await asked()
        await page.ev('PL.app.cmd.focus(); 1')
        check('late: nor is the keyboard taken from where a program has put it', (await come(), await page.ev('document.activeElement === PL.app.cmd.ta')), ([False, ''], True))
        await asked()
        await command(page, 'clear A')
        await page.ev('W.go()')
        await command(page, 'A = [8 1 6; 3 12 7; 4 9 2];')
        check('late: nor a cell opened in a variable that has gone meanwhile', await until(page, "W.own().length === 3 && [W.g().editing, W.g().ta.value]", 5), [False, ''])
        await page.ev('PL.app.cmd.focus(); 1')
        await on(page, 1, 1, button='right')
        await page.ev("W.hold('var_cell')")
        await page.ev("W.pick('Change the cell')")
        await letters(page, '7')
        check('late: Change the cell, in the menu, has the keyboard there at once', (await come(), await page.ev('PL.app.cmd.ta.value')), ([True, '7'], ''))
        await key(page, 'Escape')

        # pasted and cut
        await on(page, 0, 0)
        await page.ev("W.hold('var_edit'); W.paste('10\\t20\\n30\\t40')")
        await on(page, 2, 2)
        await letters(page, '7')
        got = await come(), await page.ev('W.active()')
        await key(page, 'Enter')
        await settle(page)
        check('late: a cell typed in while a paste is under way is the one that gets the number', (*got, await value(page, 'A')), ([True, '7'], [2, 2], '10\t20\t6\n30\t40\t7\n4\t9\t7'))
        await on(page, 0, 0)
        await page.ev("W.clip = ''; W.hold('var_text')")
        await key(page, 'x', MOD)
        await on(page, 2, 0)
        await page.ev('W.go()')
        await settle(page)
        check('late: cut, and another cell chosen at once: what was cut is emptied, not that one', (await page.ev('W.clip'), await value(page, 'A(:,1)')), ('10', '0\n30\n4'))
        await page.ev("W.open('B')")
        await on(page, 0, 0)
        await page.ev("W.hold('var_text')")
        await key(page, 'x', MOD)
        await page.ev("(() => { const i = W.vv().pager.querySelector('input'); i.value = '2'; i.dispatchEvent(new Event('change')); return 1; })()")
        await page.ev('W.go()')
        await settle(page)
        check('late: on the page it was cut from', await value(page, 'reshape(B(1,1,:), 1, 2)'), '0\t5')

        # the line over the cells
        line = "[W.vv().where.textContent, W.vv().whole.value]"
        await page.ev("W.open('P')")
        await on(page, 0, 0)
        await until(page, "W.vv().whole.value === '2.2857142857142856'", 5)
        await page.ev("W.hold('var_cell')")
        await on(page, 1, 1)
        await asyncio.sleep(0.2)
        check('late: the line over the cells has the cell that is chosen, as it is drawn, not the one before', await page.ev(line), ['(2, 2)', '1.5714'])
        await press('W.vv().whole')
        await letters(page, '0')
        got = await page.ev(line)
        await key(page, 'Enter')
        await on(page, 1, 1)
        await press('W.vv().whole')
        await page.ev('W.go()')
        await settle(page)
        check('late: it is not typed in before all of the text is here', (got, await page.ev(line), await value(page, 'isequal(P, magic(4)/7)')), (['(2, 2)', '1.5714'], ['(2, 2)', '1.5714285714285714'], '1'))
        await page.ev('W.vv().whole.select(); 1')
        await letters(page, '41')
        await command(page, 'zz = 1;')
        check('late: what is typed in it is left alone when a program has run', await page.ev(line), ['(2, 2)', '41'])
        await page.ev("W.hold('var_cell')")
        await key(page, 'Escape')
        check('late: given up, it has the text of the cell again at once', await page.ev(line), ['(2, 2)', '1.5714'])
        await page.ev('W.go()')
        await on(page, 0, 0)
        await page.ev("W.hold('var_cell')")
        await on(page, 1, 1)
        await asyncio.sleep(0.2)
        await letters(page, '3')
        await press('W.vv().whole')
        await letters(page, '5')
        await key(page, 'Enter')
        await page.ev('W.go()')
        await settle(page)
        check('late: a number begun in the cell is gone on with in the line', (await value(page, 'P(2,2)'), await page.ev('W.active()')), ('35', [2, 1]))

        # a struct's fields
        await page.ev("W.open('s')")
        got = []
        for then in ('', 'Escape', 'ArrowDown', 'the Command Window'):
            await page.ev("W.vv().list.focus(); 1")
            await key(page, 'Home')
            await page.ev("W.hold('var_cell')")
            await key(page, 'Enter')
            if then.startswith('the'):
                await press('PL.app.cmd.ta')
            elif then:
                await key(page, then)
            await page.ev('W.go()')
            got.append(await page.ev("[...W.vv().body.querySelectorAll('td input')].map((i) => i.value)"))
            if not then:
                await key(page, 'Escape')
        check('late: a field opens with its text, unless one has pressed Escape, gone to another or elsewhere', got, [['1'], [], [], []])
    finally:
        await D.leave(page, 'late')


# ---- files -----------------------------------------------------------------------------------------------
# The page's dialogs, in the page: what the one on top asks, and an answer given it.
DIALOGS = r"""Object.assign(W, {
  top() { const all = document.querySelectorAll('.pl-dialog'); return all[all.length - 1]; },
  async asked() { for (let i = 0; i < 60; i++) { if (W.top()) return W.top().querySelector('header').textContent; await T.wait(25); } return null; },
  async answer(label, text) {
    if (!(await W.asked())) return 'no dialog';
    const d = W.top();
    if (text !== undefined) d.querySelector('input[type=text]').value = text;
    const b = [...d.querySelectorAll('.pl-dfoot button')].find((x) => x.textContent === label);
    if (!b) return 'no button';
    b.click();
    await T.wait(120);
    return document.querySelectorAll('.pl-dialog').length;
  },
  read: (name) => PL.engine.fs('read', { path: `${T.dir}/${name}` }).catch(() => null),
  toast() { const t = document.querySelector('.pl-toast'); return t ? t.textContent : ''; },
  tabs: () => PL.app.docs.map((d) => d.key.replace(`${T.dir}/`, '')),
  item: (name) => PL.app.folder.items.find((i) => i.name === name),
}); 1"""


async def sec_files():
    page = await fresh()
    try:
        await page.ev(DIALOGS)
        await page.ev("(async () => { for (const [n, t] of [['one.m', 'x = 1;\\n'], ['two.m', 'x = 2;\\n'], ['three.m', 'x = 3;\\n'], ['sub/in.m', 'y = 1;\\nz = 2;\\n'], ['sub/deep/x.m', 'w = 1;\\n']]) "
                      "await PL.engine.fs('write', { path: `${T.dir}/${n}`, data: t }); await PL.app.cd(T.dir); await T.wait(200); return 1; })()")
        # Save As onto a file that is there, open in a tab of its own
        await page.ev("T.open('two.m', 'x = 2;\\n')")
        await page.ev("T.open('one.m', 'x = 1;\\n')")
        await page.ev("PL.app.saveAs(); 1")
        await page.ev("W.answer('Save', 'two.m')")
        check('files: Save As onto a file that is there asks', await page.ev('W.asked()'), 'Replace the file')
        await page.ev("W.answer('Cancel')")
        check('files: not agreed to, both files are as they were', (await page.ev("W.read('two.m')"), await page.ev("W.read('one.m')"), await page.ev('W.tabs()')), ('x = 2;\n', 'x = 1;\n', ['two.m', 'one.m']))
        await page.ev("PL.app.saveAs(); 1")
        await page.ev("W.answer('Save', 'two')")
        await page.ev("W.answer('Replace')")
        await until(page, "W.tabs().length === 1", 5)
        check('files: agreed to, it has the text, and one tab stands for it', (await page.ev("W.read('two.m')"), await page.ev('W.tabs()')), ('x = 1;\n', ['two.m']))
        await page.ev("PL.app.saveAs(); 1")
        await page.ev("W.answer('Save', 'sub')")
        check('files: Save As adds .m, so a folder\'s name does not stand in its way', await until(page, "W.read('sub.m')", 5), 'x = 1;\n')
        # renamed onto a file that is there
        await page.ev("W.read('three.m')")
        await page.ev("PL.app.folder.refresh().then(() => { PL.app.folder.rename(W.item('one.m')); return 1; })")
        await page.ev("W.answer('OK', 'three.m')")
        check('files: a name in use asks when a file is renamed to it', await page.ev('W.asked()'), 'Replace the file')
        await page.ev("W.answer('Cancel')")
        check('files: not agreed to, neither file is touched', (await page.ev("W.read('three.m')"), await page.ev("W.read('one.m')")), ('x = 3;\n', 'x = 1;\n'))
        await page.ev("PL.app.folder.rename(W.item('one.m')); 1")
        await page.ev("W.answer('OK', 'sub')")
        check('files: nor is a folder ever replaced', (await page.ev('W.toast()'), await page.ev("W.read('one.m')")), ('There is a folder sub in desktest already.', 'x = 1;\n'))
        # a folder renamed: its files' tabs and breakpoints go with it, however deep
        await page.ev("T.open('sub/in.m', 'y = 1;\\nz = 2;\\n')")
        await page.ev("(async () => { const d = T.doc('sub/in.m'); await PL.app.toggleBreakpoint(d, 2); PL.app.bpInfo[d.key] = { 2: { cond: 'y > 0', on: true } }; PL.app.syncBreakpoints(d.key); await T.wait(100); return 1; })()")
        await page.ev("PL.app.folder.rename(W.item('sub')); 1")
        await page.ev("W.answer('OK', 'moved')")
        await asyncio.sleep(0.3)
        check('files: a folder renamed: the breakpoints of its files, and their conditions, go with it',
              await page.ev("[PL.app.breakpoints, PL.app.bpInfo, T.doc('moved/in.m') && [...T.doc('moved/in.m').editor.breakpoints]]"),
              [{'/home/user/desktest/moved/in.m': [2]}, {'/home/user/desktest/moved/in.m': {'2': {'cond': 'y > 0', 'on': True}}}, [2]])
        out = await command(page, "dbstatus")
        check('files: the debugger has them there too', ('is on line 2 (if y > 0).' in out[-120:], await page.ev("PL.app.clearAllBreakpoints(); 1")), (True, 1))
        # downloaded with text that is not saved
        await page.ev("T.open('three.m', 'x = 3;\\n')")
        await typed(page, 'y = 33; ')
        got = await page.ev("(async () => { const dl = PL.util.download; let got; PL.util.download = (n, b) => { got = b; }; await PL.app.downloadFile(`${T.dir}/three.m`); PL.util.download = dl; return [await got.text(), await W.read('three.m'), W.toast()]; })()")
        check('files: a file downloaded is the one in the Editor, its saved text left alone, and that is said', got, ['y = 33; x = 3;\n', 'x = 3;\n', 'three.m, with the changes that are not saved yet.'])
        got = await page.ev("(async () => { const dl = PL.util.download, zip = PL.util.zip; let e; PL.util.zip = (x) => { e = x; return zip(x); }; PL.util.download = () => {}; await PL.app.downloadFolder(T.dir); PL.util.download = dl; PL.util.zip = zip; "
                            "const f = e.find((x) => x.name.endsWith('/three.m')); return [new TextDecoder().decode(f.data), /\\(one with changes that are not saved yet\\)/.test(W.toast())]; })()")
        check('files: and so it is in a folder\'s ZIP file', got, ['y = 33; x = 3;\n', True])
        # several closed at once
        await page.ev("T.open('two.m', 'x = 1;\\n')")
        await typed(page, '% changed ')
        await page.ev("PL.app.showDoc(T.doc('moved/in.m')); PL.app.current.menuItems().find((m) => m && m.label === 'Close the others').action(); 1")
        await page.ev('W.asked()')
        check('files: the others closed: asked once about all that is not saved', (await page.ev("document.querySelectorAll('.pl-dialog').length"), await page.ev("[...W.top().querySelectorAll('li')].map((x) => x.textContent)")), (1, ['three.m', 'two.m']))
        await page.ev("W.answer('Cancel')")
        n = await page.ev('W.tabs().length')
        check('files: given up, all are open as they were', (n, await page.ev("T.doc('two.m').dirty && T.doc('three.m').dirty")), (n, True))
        await page.ev("PL.app.current.menuItems().find((m) => m && m.label === 'Close the others').action(); 1")
        await page.ev("W.answer('Save all')")
        check('files: agreed to, all are saved and closed', (await until(page, "W.tabs().length === 1 && W.tabs()", 6), await page.ev("W.read('two.m')"), await page.ev("W.read('three.m')")), (['moved/in.m'], '% changed x = 1;\n', 'y = 33; x = 3;\n'))
        # variables
        await command(page, "keep = magic(4); unnamed = 5; keepCopy = 1;")
        await page.ev("PL.app.newVariable(); 1")
        await page.ev('W.asked()')
        check('files: New variable offers a name that is free', await page.ev("W.top().querySelector('input').value"), 'unnamed1')
        await page.ev("W.answer('OK', 'keep')")
        check('files: a name in use asks', await page.ev('W.asked()'), 'Replace the variable')
        await page.ev("W.answer('Cancel')")
        check('files: and the variable is as it was', await page.ev("W.ws('keep')"), ['4×4 double', '4×4', 'double'])
        await page.ev("PL.app.newVariable(); 1")
        await page.ev("W.answer('OK', '2x')")
        check('files: a name the language does not have is refused', await page.ev("W.toast().startsWith('2x is no name for a variable')"), True)
        await page.ev("PL.app.duplicateVariable('keep'); 1")
        await idle(page)
        check('files: a duplicate never lands on another variable', (await page.ev("W.ws('keepCopy')"), await until(page, "W.ws('keepCopy1')", 5)), (['1', '1×1', 'double'], ['4×4 double', '4×4', 'double']))
        await page.ev("PL.app.clearWorkspace(); 1")
        check('files: Clear Workspace asks first', (await page.ev('W.asked()'), await page.ev("W.top().querySelector('p').textContent")), ('Clear Workspace', 'Remove all 4 variables? Their values are lost.'))
        await page.ev("W.answer('Clear')")
        check('files: and clears', await until(page, "PL.app.ws.rows.length === 0", 5), True)
        await page.ev("document.querySelectorAll('.pl-toast').forEach((t) => t.remove()); PL.app.openFile(`${T.dir}/gone.m`).then(() => 1)")
        check('files: a file that is not there: said in words', await page.ev("[...document.querySelectorAll('.pl-toast')].pop().textContent.replace(T.dir, 'D')"), 'Could not open D/gone.m: there is no such file or folder')
        # dialogs and the keyboard
        await page.ev("PL.app.cmd.focus(); PL.util.prompt('One', 'a', 'b'); PL.util.confirm('Two', 'sure?'); 1")
        await asyncio.sleep(0.2)
        await key(page, 'Escape')
        await asyncio.sleep(0.15)
        check('files: of two dialogs the one on top hears a key, not both', await page.ev("[...document.querySelectorAll('.pl-dialog header')].map((x) => x.textContent)"), ['One'])
        order = []
        await page.ev("W.top().querySelector('input').focus(); 1")
        for _ in range(4):
            await key(page, 'Tab')
            order.append(await page.ev("W.top().contains(document.activeElement) && (document.activeElement.textContent || 'field')"))
        check('files: Tab goes round in a dialog', order, ['Cancel', 'OK', 'field', 'Cancel'])
        await key(page, 'Escape')
        await asyncio.sleep(0.15)
        check('files: and the Command Window has the keyboard again after it', await page.ev("document.activeElement === PL.app.cmd.ta"), True)
    finally:
        await D.leave(page, 'files')


# ---- checks ----------------------------------------------------------------------------------------------
SLIPS = r"""function [A, c] = slips(r, h)
%SLIPS  A function with slips in it.
tmp = 2*pi*r;
unused = 3;
A = tmp*h   % shown
x = linspce(0, 1);
for k = 1:3
	y(k) = zz + x(k);
end
end

function y = lonely(x)
y = x;
end
"""


async def sec_checks():
    page = await fresh()
    try:
        ed = "T.ed('slips.m')"
        found = f"{ed}.lint.map((x) => [x.line, x.id])"
        # the marks where the coloured text has what they are about, as [left, right, bottom] of each
        await page.ev(r"""Object.assign(W, {
          under(name, k) { const e = T.ed(name), x = e.lint[k], ls = e.lineStart(x.line); const t = T.textBox(name, ls + x.col0, ls + x.col1);
            const m = T.box(e.marksEl.querySelectorAll('.ple-lint')[k]); return Math.abs(m[0] - t[0]) < 1 && Math.abs(m[2] - t[2]) < 1 && Math.abs(m[1] + m[3] / 2 - t[1] - t[3] / 2) < 4; },
          tip() { const t = document.querySelector('.ple-tip'); return t ? t.textContent : null; },
          rest(name, at, into = 0) { const e = T.ed(name), i = e.value.indexOf(at) + into, b = T.textBox(name, i, i + 1); return [b[0] + b[2] / 2, b[1] + b[3] / 2]; },
        }); 1""")
        await page.ev(f"T.open('slips.m', {json.dumps(SLIPS)})")
        check('checks: what might be a mistake in a program is found', await until(page, f"{ed}.lint.length && {found}", 8),
              [[1, 'STOUT'], [4, 'NASGU'], [5, 'NOPRT'], [6, 'UNDEF'], [8, 'UNDEF'], [12, 'UNFCN']])
        check('checks: each is underlined, just what it is about (after a tab too)', await page.ev("[0, 1, 2, 3, 4, 5].map((k) => W.under('slips.m', k))"), [True] * 6)
        check('checks: and marked at its line\'s number and at the edge', await page.ev(f"[{ed}.gutter.querySelectorAll('.lint.is-warning').length, {ed}.bar.querySelectorAll('.tick.is-warning').length, {ed}.bar.querySelector('.sum').className]"), [6, 6, 'sum is-warning'])
        # the mouse at rest
        x, y = await page.ev("W.rest('slips.m', 'linspce', 2)")
        await page.mouse('mouseMoved', x, y, button='none')
        check('checks: the mouse at rest on it shows the message, and what would put it right', await until(page, 'W.tip()', 4),
              "'linspce' is not set here, and no function or file has that name. Did you mean linspace?Change to linspace")
        await page.mouse('mouseMoved', x + 260, y + 4, button='none')
        check('checks: and hides it when it goes elsewhere', await until(page, 'W.tip() === null', 4), True)
        await page.mouse('mouseMoved', x, y, button='none')
        await until(page, 'W.tip()', 4)
        bx, by = await page.ev("(() => { const r = document.querySelector('.ple-tip button').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
        await page.click(bx, by)
        check('checks: its button does it, in the text', await page.ev(f"{ed}.value.split('\\n')[5]"), 'x = linspace(0, 1);')
        check('checks: and the mark goes', await until(page, f"!{ed}.lint.some((x) => x.line === 6)", 6), True)
        await page.ev("document.execCommand('undo'); 1")
        check('checks: a change like any other: taken back', await page.ev(f"{ed}.value.split('\\n')[5]"), 'x = linspce(0, 1);')
        await until(page, f"{ed}.lint.some((x) => x.line === 6)", 6)
        # the keyboard
        await page.ev("T.caret('slips.m', 'unused = 3;')")
        await key(page, 'F8')
        check('checks: F8 goes to the next message and shows it', (await page.ev(f"[{ed}.cursorLine(), {ed}.cursorCol()]"), await until(page, 'W.tip()', 4)), ([5, 1], 'Terminate statement with semicolon to suppress output (in functions).Add ;'))
        await vkey(page, 'Enter', 'Enter', 13, '', 1)      # Alt+Enter
        check('checks: Alt+Enter puts it right: the semicolon after the code, before the comment', await page.ev(f"{ed}.value.split('\\n')[4]"), 'A = tmp*h;   % shown')
        await until(page, f"{ed}.lint.length === 5", 6)
        await page.ev("T.caret('slips.m', 0)")
        await key(page, 'F8', SHIFT)
        check('checks: Shift+F8 to the one before, round the start', await page.ev(f"{ed}.cursorLine()"), 12)
        check('checks: the status bar says what is found at the caret\'s line', await page.ev("PL.app.statusText.textContent"), "Line 12: Nothing in this file calls the function 'lonely'.")
        await page.ev("T.caret('slips.m', 'tmp = 2')")
        check('checks: and nothing where there is nothing', await until(page, "PL.app.statusText.textContent === ''", 4), True)
        await until(page, f"{ed}.bar.querySelectorAll('.tick').length === 5", 6)       # (drawn with the next frame after the change)
        await page.ev(f"{ed}.bar.querySelectorAll('.tick')[4].click(); 1")
        check('checks: a mark at the edge goes to its line', await page.ev(f"{ed}.cursorLine()"), 12)
        # the marks go with their lines
        await page.ev("T.caret('slips.m', 'slips in it.')")
        await typed(page, '\n% one more')
        check('checks: lines put in above: the marks go down with theirs at once', await page.ev(f"{ed}.lint.map((x) => x.line)"), [1, 5, 7, 9, 13])
        # a mistake
        await page.ev("T.open('bad.m', 'a = 1;\\nb = (a + 2;\\nc = lenght(a);\\n')")
        bad = "T.ed('bad.m')"
        check('checks: a mistake is marked in red, alone', await until(page, f"{bad}.lint.length && [{bad}.lint.map((x) => [x.line, x.kind]), {bad}.bar.querySelector('.sum').className, {bad}.gutter.querySelectorAll('.lint.is-error').length]", 8),
              [[[2, 'error']], 'sum is-error', 1])
        check('checks: the status bar says so wherever the caret is', (await page.ev("PL.app.statusText.textContent")).startswith('Line 2: '), True)
        await page.ev("(() => { const e = T.ed('bad.m'); e.value = 'a = 1;\\nb = a + 2;\\nplot(a, dta)\\n'; e.emit('change', e.value); return 1; })()")
        check('checks: a script\'s name that nothing sets', await until(page, f"{bad}.lint.length === 1 && {bad}.lint[0].kind === 'warning' && {bad}.lint[0].message", 8), "'dta' is not set here, and no function or file has that name.")
        await command(page, 'dta = 5;')
        await page.ev("PL.app.scheduleLint(T.doc('bad.m')); 1")
        check('checks: unless the workspace has it', await until(page, f"{bad}.lint.length === 0 && {bad}.bar.querySelector('.sum').className", 8), 'sum is-ok')
        await page.ev("PL.util.store.set('warnings', false); PL.app.showDoc(T.doc('slips.m')); PL.app.scheduleLint(T.doc('slips.m')); 1")
        check('checks: with warnings turned off in Preferences only mistakes are marked', await until(page, f"{ed}.lint.length === 0", 8), True)
        await page.ev("PL.util.store.remove('warnings'); 1")
        # a check that takes long (here a second and a half more), and typing that goes on: whatever else the engine is asked waits
        # for each check that is asked for
        got = await page.ev("""(async () => { const seen = []; let now = 0, most = 0; const ed = T.ed('bad.m');
          PL.engine.call = function (name, ...a) {
            if (name !== 'lint') return Object.getPrototypeOf(this).call.call(this, name, ...a);
            seen.push(a[0]); most = Math.max(most, ++now);
            return T.wait(1500).then(() => Object.getPrototypeOf(this).call.call(this, name, ...a)).finally(() => { now -= 1; });
          };
          const last = () => ed.lint.length === 1 && /dta4/.test(ed.lint[0].message);
          try {
            for (let k = 0; k < 5; k++) { ed.value = `a = ${k};\\nplot(a, dta${k})\\n`; ed.emit('change', ed.value); await T.wait(700); }
            for (let k = 0; k < 80 && !last(); k++) await T.wait(100);
            return [most, seen.length < 4 || seen, last()];
          } finally { delete PL.engine.call; } })()""")
        check('checks: one at a time, however often the text changes meanwhile, and of the last text in the end', got, [1, True, True])
        await page.ev("(() => { const e = T.ed('bad.m'); e.value = 'a = 1;\\nb = a + 2;\\nplot(a, dta)\\n'; e.emit('change', e.value); return 1; })()")
        # what a name is worth
        await command(page, 'a = magic(3); b = 2.5;')
        await page.ev("PL.app.showDoc(T.doc('bad.m')); T.frames()")
        x, y = await page.ev("W.rest('bad.m', 'b = a', 0)")
        await page.mouse('mouseMoved', x, y, button='none')
        check('checks: the mouse on a script\'s variable shows its value', await until(page, 'W.tip()', 4), 'b = 2.5000 double')
        await page.mouse('mouseMoved', 5, 5, button='none')
        await until(page, 'W.tip() === null', 4)
        # breakpoints stay with their lines
        await page.ev("T.open('bp.m', 'function r = bp(n)\\nr = 0;\\nfor k = 1:n\\n    r = r + k;\\nend\\nend\\n')")
        await page.ev("(async () => { const d = T.doc('bp.m'); await PL.app.toggleBreakpoint(d, 4); PL.app.bpInfo[d.key] = { 4: { cond: 'k == 2', on: true } }; PL.app.syncBreakpoints(d.key); return 1; })()")
        await page.ev("T.caret('bp.m', 'function r = bp(n)')")
        await typed(page, '\n% a line\n% and another')
        bps = "[PL.app.breakpoints[`${T.dir}/bp.m`], [...T.ed('bp.m').breakpoints], Object.keys(PL.app.bpInfo[`${T.dir}/bp.m`] || {})]"
        check('checks: lines put in above a breakpoint: it stays with its line, its condition too', await page.ev(bps), [[6], [6], ['6']])
        out = await command(page, 'dbstatus')
        check('checks: the engine, which has the file as it was saved, still has it there', 'is on line 4 (if k == 2).' in out[-90:], True)
        await page.ev("PL.app.save(T.doc('bp.m')).then(() => 1)")
        out = await command(page, 'dbstatus')
        check('checks: and once the file is saved, at its new line', 'is on line 6 (if k == 2).' in out[-90:], True)
        await page.ev("PL.app.cd(T.dir).then(() => { PL.app.runCommand('v = bp(3);'); return 1; })")
        check('checks: the program stops there', await until(page, "PL.app.debug && PL.app.debug.line", 10), 6)
        check('checks: with the variables of that moment', await until(page, "(PL.app.ws.rows.find((r) => r.name === 'k') || {}).value", 5), '2')
        x, y = await page.ev("W.rest('bp.m', 'r = r + k', 0)")
        await page.mouse('mouseMoved', x, y, button='none')
        check('checks: the mouse on a name shows what it is worth there', await until(page, 'W.tip()', 4), 'r = 1 double')
        await page.mouse('mouseMoved', 5, 5, button='none')
        await page.ev("PL.app.dbg('continue'); 1")
        await idle(page)
        await page.ev("T.caret('bp.m', '% and another')")
        await typed(page, '\n% third')
        await page.ev("(async () => { PL.app.closeDoc(T.doc('bp.m')); await T.wait(200); [...document.querySelectorAll('.pl-dfoot button')].find((b) => b.textContent === 'Don’t save').click(); await T.wait(200); return 1; })()")
        check('checks: closed without saving, it is back at its line of the file', await page.ev("PL.app.breakpoints[`${T.dir}/bp.m`]"), [6])
        await page.ev("PL.app.clearAllBreakpoints(); 1")
    finally:
        await D.leave(page, 'checks')


# ---- session ---------------------------------------------------------------------------------------------
KEPT = """(async () => { const db = await new Promise((r) => { const q = indexedDB.open('pylab-workspace', 1); q.onsuccess = () => r(q.result); });
  const t = db.transaction(['tabs', 'data']); const get = (s) => new Promise((r) => { const q = t.objectStore(s).getAll(); q.onsuccess = () => r(q.result); });
  const [m, d] = await Promise.all([get('tabs'), get('data')]); db.close(); return m.map((x, i) => [x.count, x.names, d[i].byteLength > 0]); })()"""


async def sec_session():
    page = await fresh()
    try:
        await command(page, "A = magic(4); s = struct('k', {1, 2}); f = @(t) t + A(1); T = table([1;2], {'a';'b'}); d = datetime(2026, 1, 2); h = figure; close(h); g = gobjects(1); c = {1, 'two'};")
        check('session: a moment after a command the workspace is kept', await until(page, f"{KEPT}.then((x) => x.length && x)", 8), [[8, ['A', 'c', 'd', 'f', 'g', 'h', 's', 'T'], True]])
        check('session: outside the home folder, where a program or a ZIP file could put another', await page.ev("PL.engine.call('list_dir', '/home/user').then((r) => r.items.some((i) => /work|session|kept/i.test(i.name)))"), False)
        await command(page, 'x = 5;')
        await until(page, f"{KEPT}.then((x) => x[0][0] === 9)", 8)
        check('session: the page loaded again', await reload(page), 'ready')
        check('session: has the variables back', await until(page, "PL.app.ws.rows.length >= 7 && PL.app.ws.rows.map((r) => r.name)", 8), ['A', 'c', 'd', 'f', 's', 'T', 'x'])
        out = await page.ev(D.OUTPUT)
        check('session: and says so, and what could not be kept', 'The workspace is as you left it: 7 variables. Not kept: g, h (' in out, True) or print('   ', out[-400:])
        out = await command(page, "clc; disp(isequal(A, magic(4)) + f(1)); disp(s(2).k); disp(T.Var2{2}); disp(year(d)); disp(c{2})")
        check('session: each worth what it was', [ln.strip() for ln in out.strip().split('\n')], ['18', '2', 'b', '2026', 'two'])
        # a program that changes nothing kept, one that clears
        await command(page, 'clear')
        check('session: cleared, nothing is kept', await until(page, f"{KEPT}.then((x) => x.length === 0)", 8), True)
        await reload(page)
        await asyncio.sleep(0.5)
        check('session: and nothing comes back', await page.ev('PL.app.ws.rows.length'), 0)
        # Python restarted, out of a calculation that Stop does not reach: offered, not put back
        await command(page, 'v = 1:5; w = 2;')
        await until(page, f"{KEPT}.then((x) => x.length === 1)", 8)
        await page.ev("PL.app.runCommand('v = svd(rand(3000));'); 1")
        await until(page, 'PL.engine.busy && !PL.app.stopBtn.hidden', 5)
        await page.ev('PL.app.stopBtn.click(); 1')
        check('session: a calculation that does not stop: the window says what a restart does, and its button comes',
              await until(page, f"!PL.app.restartBtn.hidden && {D.OUTPUT}.trim().endsWith('Restart Python to stop it; the workspace from before the program can be brought back then.')", 10), True)
        await page.ev('PL.app.restartBtn.click(); 1')
        await until(page, "!!document.querySelector('.pl-dialog')", 4)
        await page.ev("[...document.querySelectorAll('.pl-dialog button')].find((b) => b.textContent === 'Restart').click(); 1")
        await until(page, "PL.engine.state === 'loading'", 5)
        await until(page, "PL.engine.state === 'ready'", 90)
        link = "[...PL.app.cmd.out.querySelectorAll('a[data-page]')].pop()"
        check('session: after a restart the workspace is empty, and the one from before is offered', (await until(page, f"!!{link}", 8), await page.ev('PL.app.ws.rows.length'), 'The workspace from before the restart is kept: v, w. Bring it back' in await page.ev(D.OUTPUT)), (True, 0, True))
        # (as somebody does who types a command first, and has that one's workspace kept too)
        await command(page, 'w = 7;')
        check('session: what is made after it is kept beside that', await until(page, f"{KEPT}.then((x) => x.length === 2 && x)", 8), [[1, ['w'], True], [2, ['v', 'w'], True]])
        two = "PL.app.ws.rows.length === 2 && PL.app.ws.rows.map((r) => [r.name, r.value])"
        await page.ev(f"{link}.click(); 1")
        check('session: the link brings it back; a name in use keeps its value', await until(page, two, 8), [['v', '[1,2,3,4,5]'], ['w', '7']])
        check('session: ... which the window says', await until(page, f"{D.OUTPUT}.includes('1 variable came back. w has a value by now, which it keeps: clear it, and the same link brings the former one back.')", 4), True)
        await command(page, 'clear w')
        await page.ev(f"{link}.click(); 1")
        check('session: ... and once it is cleared the same link brings that too', (await until(page, two, 8), await until(page, f"{D.OUTPUT}.trim().endsWith('1 variable came back.')", 4)), ([['v', '[1,2,3,4,5]'], ['w', '2']], True))
        check('session: all of it back, it is the one workspace that is kept', await until(page, f"{KEPT}.then((x) => x.length === 1 && x)", 8), [[2, ['v', 'w'], True]])
        await page.ev(f"{link}.click(); 1")
        check('session: ... and pressed once more, the link says that they are there', await until(page, f"{D.OUTPUT}.trim().endsWith('Its variables are back already.')", 8), True)
        # restarted again, a command that makes nothing, and the page loaded again
        await page.ev("PL.engine.restart(); 1")
        await until(page, "PL.engine.state === 'ready'", 90)
        await command(page, 'disp(1)')
        await asyncio.sleep(1.6)       # (by then an empty workspace has been seen to)
        await reload(page)
        check('session: a command that makes nothing leaves it, and a page loaded again offers it', (await until(page, f"!!{link}", 8), await page.ev('PL.app.ws.rows.length'), 'The workspace from before the restart is kept: v, w. Bring it back' in (await page.ev(D.OUTPUT))), (True, 0, True))
        await page.ev(f"{link}.click(); 1")
        check('session: whole again', (await until(page, two, 8), await until(page, f"{D.OUTPUT}.trim().endsWith('The workspace is as you left it: 2 variables.')", 4)), ([['v', '[1,2,3,4,5]'], ['w', '2']], True))
        # another visit: a tab of its own
        await until(page, f"{KEPT}.then((x) => x.length === 1 && x[0][0] === 2)", 8)
        await page.ev("sessionStorage.removeItem('pylab.tab'); 1")
        await reload(page)
        check('session: at a later visit the workspace of the last one is offered', (await until(page, f"!!{link}", 8), await page.ev('PL.app.ws.rows.length')), (True, 0))
        check('session: with when it was, and what is in it', bool(await page.ev(f"/The workspace of your last visit \\(.*\\d.*\\) is kept: v, w\\. Bring it back/.test({D.OUTPUT})")), True)
        await page.ev(f"{link}.click(); 1")
        await until(page, two, 8)
        await page.ev(f"{link}.click(); 1")
        check('session: a second press says that they are there', await until(page, f"{D.OUTPUT}.trim().endsWith('Its variables are back already.')", 8), True)
        # restarted (once this tab has them kept as its own), and something made since: the page loaded again has that
        await until(page, f"{KEPT}.then((x) => x.length === 2)", 8)
        await page.ev("PL.engine.restart(); 1")
        await until(page, "PL.engine.state === 'ready'", 90)
        await command(page, 'x = 3;')
        check('session: restarted, with something made since: kept beside what was before, and the other tab\'s', await until(page, f"{KEPT}.then((x) => x.length === 3 && x.map((k) => k[1].join()).sort())", 8), ['v,w', 'v,w', 'x'])
        await reload(page)
        check('session: loaded again with something made since, the page has that, and what was before is let go',
              (await until(page, "PL.app.ws.rows.length === 1 && PL.app.ws.rows[0].name", 8), await until(page, f"{KEPT}.then((x) => x.length === 2 && x)", 8)), ('x', [[2, ['v', 'w'], True], [1, ['x'], True]]))
        # turned off
        await page.ev("PL.engine.session('on', { keep: false }).then(() => 1)")
        await command(page, 'q = 1;')
        await asyncio.sleep(1.6)
        check('session: turned off, nothing is kept, and what was is gone', await page.ev(KEPT), [])
    finally:
        await D.leave(page, 'session')


# ---- views -----------------------------------------------------------------------------------------------
PROG = r"""%% Numbers
% nothing but numbers
n = 200;
x = twice(1:n);

%% A sum
total = 0;
for k = 1:n
    total = total + x(k);
end

function y = twice(x)
% x doubled
y = 2*x;
helper = 1;
y = y + helper - 1;
end

function z = lonely(x)
z = twice(x);
end
"""


async def sec_views():
    page = await fresh()
    try:
        await page.ev(DIALOGS)
        await page.ev("(async () => { await PL.engine.fs('write', { path: `${T.dir}/other.m`, data: 'function r = other(a)\\n%OTHER  Another one.\\nr = twice_as(a);\\nend\\n' }); await PL.engine.fs('write', { path: `${T.dir}/sub/deep.txt`, data: 'Total: 5\\nsubtotal 6\\n' }); await PL.app.cd(T.dir); return 1; })()")
        await page.ev(f"T.open('prog.m', {json.dumps(PROG)})")
        ed = "T.ed('prog.m')"
        # Go To
        await page.ev(f"T.caret('prog.m', 'total = 0')")
        await page.ev("PL.app.gotoBtn.click(); 1")
        items = await page.ev("[...document.querySelectorAll('.pl-menu [role^=menuitem], .pl-menu .pl-menu-label')].map((b) => b.textContent)")
        check('views: Go To lists the file\'s sections and functions, the ones the caret is in ticked', items[4:], ['Sections', 'Numbers1', '✓A sum6', 'Functions', 'twice12', 'lonely19'])
        check('views: a function gone to', (await page.ev("W.pick('twice')"), await page.ev(f"{ed}.cursorLine()")), (True, 12))
        await page.ev("PL.app.gotoBtn.click(); 1")
        check('views: and back', (await page.ev("W.pick('Back to line 7 of prog.m')"), await page.ev(f"{ed}.cursorLine()")), (True, 7))
        # where a name is defined
        await page.ev("T.caret('prog.m', 'x = twi')")
        await key(page, 'd', MOD)
        check('views: Ctrl or ⌘+D on a function of the file goes to it', await page.ev(f"{ed}.cursorLine()"), 12)
        await page.ev("T.caret('prog.m', 'y = y + hel')")
        await key(page, 'd', MOD)
        check('views: on a variable, to its first value in that function', await page.ev(f"{ed}.cursorLine()"), 15)
        await page.ev("T.caret('prog.m', 'z = twi').then(() => { T.ed('prog.m').revealLine(20, false); return T.frames(); })")
        x, y = await page.ev("(() => { const e = T.ed('prog.m'), i = e.value.indexOf('z = twi') + 6, b = T.textBox('prog.m', i, i + 1); return [b[0] + 2, b[1] + b[3] / 2]; })()")
        await page.click(x, y, modifiers=MOD)
        check('views: a click with the key held does the same', await until(page, f"{ed}.cursorLine() === 12", 4), True)
        await typed(page, '\nother(3)\n')
        await page.ev("T.caret('prog.m', 'othe')")
        await key(page, 'd', MOD)
        check('views: a file\'s function opens its file', await until(page, "PL.app.current.title === 'other.m'", 5), True)
        await page.ev("T.caret('other.m', 'twice_a')")
        await key(page, 'd', MOD)
        check('views: a name that nothing has is said to have none', await until(page, "PL.app.statusText.textContent", 4), 'twice_as is not defined here, and no function or file has that name.')
        # Find Files
        await page.ev("(() => { const e = T.ed('prog.m'); PL.app.showDoc(T.doc('prog.m')); const i = e.value.indexOf('total'); e.ta.setSelectionRange(i, i + 5); return 1; })()")
        await key(page, 'F', MOD | SHIFT)
        ff = 'PL.app.current.shown'
        check('views: Find Files opens with the text selected in the Editor', await until(page, f"PL.app.current.kind === 'find' && {ff}.said.textContent && {ff}.input.value", 6), 'total')
        rows = f"[...{ff}.list.querySelectorAll('button')].map((b) => b.className + ' ' + b.textContent)"
        check('views: each line of the programs that has it, the unsaved text as the Editor has it', await page.ev(rows), ['file prog.m3', 'hit 7total = 0;', 'hit 9total = total + x(k);', 'hit 9total = total + x(k);'])
        await page.ev(f"(() => {{ const s = {ff}.kind; s.value = [...s.options].find((o) => /text/.test(o.textContent)).value; s.dispatchEvent(new Event('change')); return 1; }})()")
        check('views: other text files and the folders in it too', await until(page, f"{rows}.length === 7 && {rows}.slice(4)", 5), ['file sub/deep.txt2', 'hit 1Total: 5', 'hit 2subtotal 6'])
        check('views: counted', await page.ev(f"{ff}.said.textContent"), '5 lines in 2 files of 3')
        await page.ev(f"{ff}.el.querySelector('.is-matchcase').click(); 1")
        await until(page, f"{rows}.length === 6", 5)
        await page.ev(f"{ff}.el.querySelector('.is-word').click(); 1")
        check('views: with letter case and whole words, fewer', await until(page, f"{rows}.length === 4 && {ff}.said.textContent", 5), '3 lines in 1 file of 3')
        await page.ev(f"{ff}.list.querySelectorAll('button.hit')[1].click(); 1")
        check('views: a line found opens there, the text chosen', await until(page, f"PL.app.current.title === 'prog.m' && {ed}.selectedText() === 'total' && {ed}.cursorLine()", 5), 9)
        await page.ev("PL.util.store.remove('findFiles'); 1")
        # Run and Time
        await page.ev(f"(async () => {{ const e = {ed}; e.value = {json.dumps(PROG)}; e.emit('change', e.value); await PL.app.save(T.doc('prog.m')); return 1; }})()")
        await page.ev("PL.app.runTimeBtn.click(); 1")
        prof = await until(page, "PL.app.current.kind === 'profile' && PL.app.current.shown.p && PL.app.current.shown.p.funcs.length && [...document.querySelectorAll('.pl-prof .funcs tbody tr')].map((r) => [r.cells[0].textContent, r.cells[1].textContent])", 12)
        check('views: Run and Time runs the file and shows its functions with their calls', sorted(prof or []), [['prog', '1'], ['twice', '1']])
        check('views: the lines of the one that took the most, each with how often it ran', await page.ev("[...document.querySelectorAll('.pl-prof .lines tbody tr')].map((r) => [r.cells[0].textContent, r.cells[1].textContent])"), [['3', '1'], ['4', '1'], ['7', '1'], ['8', '201'], ['9', '200']])
        check('views: the program ran as Run runs it', await page.ev("W.ws('total')"), ['40200', '1×1', 'double'])
        await page.ev("[...document.querySelectorAll('.pl-prof .funcs tbody tr')].find((r) => /twice/.test(r.textContent)).click(); 1")
        check('views: another function chosen, its lines', await page.ev("[...document.querySelectorAll('.pl-prof .lines tbody tr')].map((r) => r.cells[0].textContent)"), ['14', '15', '16'])
        await page.ev("document.querySelector('.pl-prof .lines tbody tr').click(); 1")
        check('views: a line opens in the Editor', await until(page, f"PL.app.current.title === 'prog.m' && {ed}.cursorLine()", 5), 14)
        await command(page, 'profile viewer')
        check('views: profile viewer shows it from a command too', await until(page, "PL.app.current.kind === 'profile'", 5), True)
        # a window made narrow and wide again
        for w in (600, 1500):
            await page.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
            await asyncio.sleep(0.5)
        check('views: a window made narrow and wide again shows the tab it showed', await page.ev("PL.app.current.kind + ' ' + PL.app.current.group.active.kind"), 'profile profile')
    finally:
        await D.leave(page, 'views')


# ---- panels ----------------------------------------------------------------------------------------------
async def sec_panels():
    page = await fresh()
    try:
        await page.ev(DIALOGS)
        await page.ev("PL.app.history.clear(); 1")
        # Command History
        await page.ev("(async () => { for (let i = 0; i < 40; i++) await PL.app.runCommand(`a${i} = ${i};`, { silent: false }); return 1; })()", timeout=60)
        await command(page, 'nosuchname')
        inview = "(() => { const l = PL.app.histPanel.list, r = l.getBoundingClientRect(), x = [...l.querySelectorAll('.pl-hist-item')].pop(), q = x.getBoundingClientRect(); return [x.innerText.replace(/\\s+/g, ' '), q.top >= r.top && q.bottom <= r.bottom + 1, x.classList.contains('is-err')]; })()"
        check('panels: the latest command is in view in a history longer than its window, an error marked', await page.ev(inview), ['nosuchname, an error', True, True])
        tip = "(() => { const x = [...PL.app.histPanel.list.querySelectorAll('.pl-hist-item')].at(-1), had = x.title; x.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); return [had, x.title]; })()"
        check('panels: ... with all of it in its tooltip, once the pointer is there', await page.ev(tip), ['', 'nosuchname'])
        check('panels: and each is there once', await page.ev("PL.app.histPanel.list.querySelectorAll('.pl-hist-item').length"), 41)
        await page.ev("PL.app.histPanel.list.scrollTop = 0; 1")
        await page.ev("PL.app.histPanel.find.focus(); 1")
        await letters(page, 'a3')
        check('panels: a text over it leaves the commands that have it', await page.ev("[...PL.app.histPanel.list.querySelectorAll('.pl-hist-item')].map((x) => x.textContent)"), ['a3 = 3;'] + [f'a{i} = {i};' for i in range(30, 40)])
        await key(page, 'ArrowUp')
        await key(page, 'ArrowUp', SHIFT)
        check('panels: arrows choose among them, with Shift several', await page.ev('PL.app.histPanel.selectedText()'), 'a38 = 38;\na39 = 39;')
        await page.ev("PL.app.cmd.clear(); 1")
        await key(page, 'Enter')
        await idle(page)
        check('panels: Enter runs them', '>> a38 = 38;\n   a39 = 39;' in await page.ev(D.OUTPUT), True)
        await page.ev("(() => { const h = PL.app.histPanel; h.find.focus(); return 1; })()")
        await key(page, 'Escape')
        check('panels: Escape in the field brings all of them back', await page.ev("PL.app.histPanel.find.value === '' && PL.app.histPanel.list.querySelectorAll('.pl-hist-item').length"), 42)
        # the Workspace
        await command(page, 'clear; A = [3 1; NaN -2]; w = 5; txt = "abc"; s = single([1 2 3]);')
        cols = "[...PL.app.ws.table.querySelectorAll('th')].map((x) => x.textContent.replace(/[▲▼]/, ''))"
        rows = "[...PL.app.ws.table.querySelectorAll('tbody tr')].map((r) => [...r.cells].map((c, i) => i ? c.textContent : r.dataset.name))"
        check('panels: the Workspace has its four columns to begin with', await page.ev(cols), ['Name', 'Value', 'Size', 'Class'])
        for label in ('Min', 'Mean', 'Bytes'):
            await page.ev(f"PL.app.ws.menuItems().find((m) => m.label === '{label}').action(); 1")
            await asyncio.sleep(0.15)
        check('panels: others are put to them from its menu', await page.ev(cols), ['Name', 'Value', 'Size', 'Class', 'Min', 'Mean', 'Bytes'])
        got = {r[0]: r[4:] for r in await page.ev(rows)}
        check('panels: worked out for each variable that has them, NaN aside', [got['A'], got['s'], got['w'], got['txt'][:2]], [['-2', '0.66667', '32 B'], ['1', '2', '12 B'], ['5', '5', '8 B'], ['', '']])
        await command(page, 'A(1) = 9;')
        check('panels: and again after a command', [r[5] for r in await page.ev(rows) if r[0] == 'A'], ['2.6667'])
        await page.ev("PL.app.ws.el.focus(); 1")
        await key(page, 'ArrowDown')
        await key(page, 'ArrowDown', SHIFT)
        check('panels: its variables by the arrow keys, with Shift several', await page.ev('PL.app.ws.selected().map((r) => r.name)'), ['A', 's'])
        # the part of its pane under the last variable is the Workspace's too
        x, y, bare = await page.ev("(() => { const r = PL.app.ws.el.closest('.pl-panel-body').getBoundingClientRect(); return [r.left + 60, r.bottom - 20, PL.app.ws.table.getBoundingClientRect().bottom < r.bottom - 30]; })()")
        await page.ev("PL.app.cmd.focus(); 1")
        await page.click(x, y)
        check('panels: a press under the last variable gives the Workspace the keyboard', [bare, await page.ev('document.activeElement === PL.app.ws.el')], [True, True])
        await page.mouse('mousePressed', x, y, button='right')
        await page.mouse('mouseReleased', x, y, button='right')
        check('panels: ... and a right press there its menu', bool(await until(page, "[...document.querySelectorAll('.pl-menu button')].some((b) => b.textContent.startsWith('New variable from the clipboard'))", 3)), True)
        has = "[document.querySelectorAll('.pl-menu').length, document.activeElement === PL.app.ws.el]"
        await key(page, 'Escape')
        check('panels: the menu closed by Escape, the Workspace has the keyboard again', await page.ev(has), [0, True])
        await page.mouse('mousePressed', x, y, button='right')
        await page.mouse('mouseReleased', x, y, button='right')
        item = await page.ev("(() => { const b = [...document.querySelectorAll('.pl-menu button')].find((x) => x.textContent.includes('Max'))?.getBoundingClientRect(); return b && [b.x + 40, b.y + b.height / 2]; })()")
        await page.click(*(item or (x, y)))
        check('panels: ... and so it has when something was chosen', await page.ev(f"[...{has}, PL.app.ws.shown.includes('max')]"), [0, True, True])
        await page.ev("PL.app.ws.toggleColumn('max'); 1")
        await page.ev("W.paste('time\\tflow\\n0\\t1,5\\n1\\t2,25'); 1")
        check('panels: cells pasted in the Workspace are a new variable: under names a table', await until(page, "PL.app.current && PL.app.current.kind === 'var' && [PL.app.current.vv.name, W.ws(PL.app.current.vv.name)]", 6), ['pasted1', ['[2×2 table]', '2×2', 'table']])
        # (Firefox sends a paste outside of a field to where text was marked last, whatever has the keyboard)
        await page.ev("PL.app.ws.el.focus(); W.paste('7\\t8', document.querySelector('.pl-out') || document.body); 1")
        check('panels: ... wherever the browser sends the paste while the Workspace has the keyboard', await until(page, "W.ws('pasted2')", 6), ['[7,8]', '1×2', 'double'])
        await page.ev("PL.app.cmd.focus(); W.paste('9\\t9', document.body); 1")
        await asyncio.sleep(0.5)
        check('panels: ... and nothing of it when something else has', await page.ev("W.ws('pasted3') || null"), None)
        await page.ev("PL.app.ws.menuItems().filter((m) => ['Min', 'Mean', 'Bytes'].includes(m.label)).forEach((m) => PL.app.ws.toggleColumn(m.label.toLowerCase())); 1")
        # the Current Folder: several at once, moved
        await page.ev("(async () => { for (const n of ['a.m', 'b.m', 'c.txt', 'd.csv']) await PL.engine.fs('write', { path: `${T.dir}/${n}`, data: `% ${n}\\n1,2\\n` }); await PL.engine.fs('write', { path: `${T.dir}/box/a.m`, data: '% in box\\n' }); await PL.app.cd(T.dir); await PL.app.folder.refresh(); return 1; })()")
        row = lambda n: f"PL.app.folder.table.querySelector('tr[data-name=\"{n}\"]')"  # noqa: E731
        async def on_row(name, modifiers=0):
            x, y = await page.ev(f"(() => {{ const r = {row(name)}.getBoundingClientRect(); return [r.left + 40, r.top + r.height / 2]; }})()")
            await page.click(x, y, modifiers=modifiers)
        await on_row('b.m')
        await on_row('d.csv', SHIFT)
        chosen = "PL.app.folder.chosen().map((i) => i.name)"
        check('panels: Shift chooses files in a row', await page.ev(chosen), ['b.m', 'c.txt', 'd.csv'])
        await on_row('c.txt', MOD)
        check('panels: the command key takes one out', await page.ev(chosen), ['b.m', 'd.csv'])
        x0, y0 = await page.ev(f"(() => {{ const r = {row('b.m')}.getBoundingClientRect(); return [r.left + 40, r.top + 8]; }})()")
        x1, y1 = await page.ev(f"(() => {{ const r = {row('box')}.getBoundingClientRect(); return [r.left + 40, r.top + 8]; }})()")
        check('panels: they are dragged onto a folder', await page.drag_to(x0, y0, x1, y1), True)
        check('panels: and are in it', await until(page, "PL.engine.call('list_dir', `${T.dir}/box`).then((r) => r.items.length === 3 && r.items.map((i) => i.name))", 6), ['a.m', 'b.m', 'd.csv'])
        check('panels: and here no longer', await until(page, "PL.app.folder.items.length === 3 && PL.app.folder.items.map((i) => i.name)", 5), ['box', 'a.m', 'c.txt'])
        await page.ev("PL.app.folder.move(['a.m'], `${T.dir}/box`); 1")
        check('panels: onto a file of that name there: asked', await page.ev('W.asked()'), 'Replace the file')
        await page.ev("W.answer('Cancel')")
        check('panels: and left alone when not agreed to', (await page.ev("W.read('box/a.m')"), await page.ev("W.read('a.m')")), ('% in box\n', '% a.m\n1,2\n'))
        await page.ev("PL.app.folder.move(['box'], `${T.dir}/box`); 1")
        await asyncio.sleep(0.3)
        check('panels: a folder is not moved into itself', (await page.ev("W.toast()"), await page.ev("PL.app.folder.items.some((i) => i.name === 'box')")), ('box cannot be moved into itself.', True))
        await on_row('a.m')
        await on_row('c.txt', SHIFT)
        await key(page, 'Delete')
        check('panels: several deleted at once: named in the question', (await page.ev('W.asked()'), await page.ev("W.top().querySelector('p').textContent")), ('Delete', 'Delete these 2: a.m, c.txt? What is deleted can be restored for 30 days (Deleted files… in this window’s menu).'))
        await page.ev("W.answer('Delete')")
        check('panels: and gone', await until(page, "PL.app.folder.items.length === 1", 5), True)
        # Details
        await page.ev("(async () => { await PL.engine.fs('write', { path: `${T.dir}/t.csv`, data: 'x,y\\n1,2\\n3,4\\n' }); const c = document.createElement('canvas'); c.width = 30; c.height = 20; const b = await new Promise((r) => c.toBlob(r)); await PL.engine.fs('write', { path: `${T.dir}/p.png`, data: await b.arrayBuffer(), binary: true });"
                      " const z = await PL.util.zip([{ name: 'in/a.txt', data: new Uint8Array(2000), time: new Date() }]); await PL.engine.fs('write', { path: `${T.dir}/z.zip`, data: await z.arrayBuffer(), binary: true }); await PL.app.folder.refresh(); return 1; })()")
        det = "PL.app.details.el"
        await on_row('t.csv')
        check('panels: Details shows a text file\'s first lines and how many it has', await until(page, f"{det}.querySelector('pre') && [{det}.querySelector('pre').textContent, {det}.querySelector('.pl-muted').textContent.split(' · ').slice(0, 2)]", 5), ['x,y\n1,2\n3,4\n', ['3 lines', '12 B']])
        await on_row('p.png')
        check('panels: a picture, with its size', await until(page, f"{det}.querySelector('img') && {det}.querySelector('.pl-muted').textContent.startsWith('30 × 20')", 5), True)
        await on_row('z.zip')
        check('panels: what is in a ZIP file', await until(page, f"{det}.querySelector('td') && [...{det}.querySelectorAll('td')].map((x) => x.textContent)", 5), ['in/a.txt', '2.0 KB'])
        # the Command Window's output and the status bar
        await command(page, 'clc')
        await command(page, 'disp(40 + 2)')
        await page.ev("(() => { const n = document.createTreeWalker(PL.app.cmd.out, NodeFilter.SHOW_TEXT); let t; while ((t = n.nextNode())) if (t.data.includes('disp(40')) break; const r = document.createRange(); r.setStart(t, 5); r.setEnd(t, 11); const s = getSelection(); s.removeAllRanges(); s.addRange(r); PL.app.cmd.el.focus(); return String(s); })()")
        await key(page, 'F9')
        await idle(page)
        check('panels: F9 runs what is selected in the output', (await page.ev(D.OUTPUT)).strip().endswith('ans =\n\n    42'), True) or print('   ', repr(await page.ev(D.OUTPUT)))
        await page.ev("getSelection().removeAllRanges(); PL.app.cmd.el.focus(); 1")
        await letters(page, 'q')
        check('panels: a letter typed after a press in the output is at the prompt', await page.ev("[document.activeElement === PL.app.cmd.ta, PL.app.cmd.ta.value]"), [True, 'q'])
        await key(page, 'Escape')
        await command(page, 'pause(1.2)')
        check('panels: the status bar says how long a program took', bool(await page.ev(r"/^Ready · took 1\.\d s$/.test(PL.app.stateEl.textContent)")), True) or print('   ', await page.ev('PL.app.stateEl.textContent'))
        await command(page, '1;')
        check('panels: and nothing of one that took no time', await page.ev("PL.app.stateEl.textContent"), 'Ready')
        # figures: clear of the toolstrip, tiled
        await command(page, 'figure(1), plot(1:3), figure(2), figure(3)')
        where = "[...PL.app.figures.wins.values()].map((w) => { const r = w.el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })"
        top = await page.ev("PL.app.main.getBoundingClientRect().top")
        check('panels: figures open under the toolstrip', all(r[1] >= top for r in await page.ev(where)), True)
        await page.ev("PL.app.figures.tile(); 1")
        r = await page.ev(where)
        apart = all(a[2] <= b[0] + 1 or b[2] <= a[0] + 1 or a[3] <= b[1] + 1 or b[3] <= a[1] + 1 for i, a in enumerate(r) for b in r[i + 1:])
        check('panels: tiled, none lies over another and all are over the desktop', (apart, all(x[1] >= top for x in r)), (True, True)) or print('   ', r)
        await asyncio.sleep(0.4)
        out = await command(page, "clc; p = get(1, 'Position'); disp(round(p(3:4)))")
        size = await page.ev("(() => { const w = [...PL.app.figures.wins.values()].find((x) => x.fig.number === 1); const s = w.canvasSize(); return [s.w, s.h]; })()")
        check('panels: and the program knows the new sizes', [int(x) for x in out.split()], [round(x) for x in size])
        await command(page, 'close all')
    finally:
        await D.leave(page, 'panels')


# ---- typing ----------------------------------------------------------------------------------------------
async def sec_typing():
    page = await fresh()
    try:
        hint = "(() => { const h = document.querySelector('.pl-hint'); return h && [[...h.querySelectorAll('.f')].map((f) => f.textContent), [...h.querySelectorAll('b')].map((b) => b.textContent), h.querySelector('.s').textContent]; })()"
        await page.ev("T.open('p.m', 'a = 1;\\n\\nfunction r = mine(first, second, varargin)\\nr = first;\\nend\\n')")
        ed = "T.ed('p.m')"
        line = "T.line('p.m')"
        async def at(text, where=None):
            """The second line's text, the caret at its end (or after a part of it)."""
            await page.ev(f"(async () => {{ const e = {ed}; e.value = 'a = 1;\\n' + {json.dumps(text)} + '\\n\\nfunction r = mine(first, second, varargin)\\nr = first;\\nend\\n'; e._draw(true); await T.caret('p.m', {7 + (len(text) if where is None else where)}); return 1; }})()")
        # brackets and quotes in pairs
        await at('')
        await letters(page, 'x = f([1 2')
        check('typing: a bracket typed brings its closing one', await page.ev(line), 'x = f([1 2])')
        await letters(page, '])')
        check('typing: typed all the same, the closing ones are gone past', (await page.ev(line), await page.ev(f"{ed}.cursorCol()")), ('x = f([1 2])', 13))
        await letters(page, ";y = 'it")
        check('typing: a quote too', await page.ev(line), "x = f([1 2]);y = 'it'")
        await letters(page, "';z = x'")
        check('typing: gone past the same way; after a name it is the transpose and stays alone', await page.ev(line), "x = f([1 2]);y = 'it';z = x'")
        whole = ["disp('hi')", "c = {'a', \"b\"};", "if any(x(:) > 3), fprintf('%d (%s)\\n', 1, 'a'), end", "s = ['it''s ' num2str(b')];"]
        got = []
        for text in whole:
            await at('')
            await letters(page, text)
            got.append(await page.ev(line))
        check('typing: whole lines stand as they were typed, a bracket after a text too', got, whole)
        got = []
        for before, typed, after in (('set(gca, ', "'Box', 'on', ", "'XLim', [0 1])"), ('plot(x, y, ', "'o'", ", '-r')"), ("c = {'a", "'", "', 'b'};")):
            await at(before + after, len(before))
            await letters(page, typed)
            got.append((await page.ev(line), await page.ev(f"{ed}.cursorCol()")))
        check('typing: a text typed just before another leaves that one whole; at the end of one, its closing quote is gone past', got,
              [("set(gca, 'Box', 'on', 'XLim', [0 1])", 23), ("plot(x, y, 'o', '-r')", 15), ("c = {'a', 'b'};", 9)])
        await at('')
        await letters(page, '(')
        await key(page, 'Backspace')
        check('typing: Backspace in an empty pair takes both', await page.ev(line), '')
        await at('foo bar', 0)
        await letters(page, '(')
        check('typing: before a word a bracket stays alone', await page.ev(line), '(foo bar')
        await at('x = abc;')
        await page.ev(f"{ed}.ta.setSelectionRange(11, 14); 1")
        await letters(page, '[')
        check('typing: with text selected it goes around it, still selected', (await page.ev(line), await page.ev(f"{ed}.selectedText()")), ('x = [abc];', 'abc'))
        await at('')
        await vkey(page, '[', 'Digit8', 56, '[', 1)
        check('typing: typed with Alt, as on a Swedish keyboard, it is a pair as well', await page.ev(line), '[]')
        await at('% note ')
        await letters(page, "don't (")
        check('typing: in a comment nothing is added', await page.ev(line), "% note don't (")
        await at('s = ')
        await letters(page, "'a (b'")
        check('typing: nor in a text', await page.ev(line), "s = 'a (b'")
        await page.ev("PL.util.store.set('pairs', false); 1")
        await at('')
        await letters(page, "(['")
        check('typing: turned off in Preferences, a bracket is a bracket', await page.ev(line), "(['")
        await page.ev("PL.util.store.remove('pairs'); 1")
        await at('')
        await letters(page, 'x = (')
        await page.ev("document.execCommand('undo'); 1")
        check('typing: undo takes the pair back as one', await page.ev(line), 'x = ')
        # a dead key first: ^ and ~ on many keyboards, ' and " on some
        got = []
        for sign, then, text in (('^', '(', '^('), ('~', '[', '~['), ('^', '2', '^2'), ('^', 'e', 'ê')):
            await at('x = y')
            await dead(page, sign, then, text)
            got.append((await page.ev(line), await page.ev(f"{ed}.cursorCol()")))
        check('typing: a bracket right after a dead key: both once, the bracket closed; a digit or a letter alone', got, [('x = y^()', 8), ('x = y~[]', 8), ('x = y^2', 8), ('x = yê', 7)])
        await at('')
        await letters(page, 'disp(')
        await dead(page, "'", 'h', "'h")
        await letters(page, 'i')
        await dead(page, "'", ')', "')")
        check('typing: a closing one that comes so is gone past too', (await page.ev(line), await page.ev(f"{ed}.cursorCol()")), ("disp('hi')", 11))
        await at('x = y')
        # (Windows shows nothing for the dead key, and gives its sign with the next one)
        kept = await page.ev(f"(() => {{ const t = {ed}.ta, press = (key) => t.dispatchEvent(new KeyboardEvent('keydown', {{ key, bubbles: true, cancelable: true }})); return [press('Dead'), press('Shift'), press('('), document.execCommand('insertText', false, '^'), document.execCommand('insertText', false, '(')]; }})()")
        await asyncio.sleep(0.15)
        check("typing: with both signs at the second key, as on Windows, the same", (kept, await page.ev(line)), ([True] * 5, 'x = y^()'))
        await letters(page, '(')
        check('typing: and the key after that is any other', await page.ev(line), 'x = y^(())')
        # how a function is called
        await at('')
        await letters(page, 'linspace(')
        got = await until(page, hint, 4)
        check('typing: the ways to call a function, a moment after its parenthesis, the first input in bold', got,
              [['y = linspace(a, b)', 'y = linspace(a, b, n)'], ['a', 'a'], 'Points evenly spaced between two values, both ends included.'])
        over = await page.ev(f"(() => {{ const h = document.querySelector('.pl-hint').getBoundingClientRect(), p = {ed}._point(7); return [h.bottom <= p.y && h.bottom > p.y - 12 || h.top >= p.y + {ed}._lh(), Math.abs(h.left - p.x) < 3]; }})()")
        check('typing: over the line (or under it at the window\'s top), at the name', over, [True, True])
        await letters(page, '0, 1, ')
        check('typing: it follows the inputs, and leaves out the forms that have no more', await until(page, f"(() => {{ const h = {hint}; return h && h[1][0] === 'n' && h.slice(0, 2); }})()", 4), [['y = linspace(a, b, n)'], ['n']])
        await letters(page, 'mine(')
        check('typing: a function of the file itself, as its own line has it', await until(page, f"(() => {{ const h = {hint}; return h && /mine/.test(h[0][0]) && h; }})()", 4), [['r = mine(first, second, varargin)'], ['first'], 'a function of this file'])
        await letters(page, '1, 2, 3, 4')
        check('typing: varargin stands for all that follow', await until(page, f"(() => {{ const h = {hint}; return h && h[1][0] === 'varargin'; }})()", 4), True)
        await letters(page, ')')
        check('typing: its parenthesis closed, the one around it', await until(page, f"(() => {{ const h = {hint}; return h && /linspace/.test(h[0][0]) && h[1]; }})()", 4), ['n'])
        await key(page, 'Escape')
        check('typing: Escape sends it away', await page.ev(hint), None)
        await letters(page, ', ')
        await asyncio.sleep(0.6)
        check('typing: and it stays away in these parentheses', await page.ev(hint), None)
        await vkey(page, ' ', 'Space', 32, modifiers=D.CTRL | SHIFT)
        check('typing: until asked for', bool(await until(page, hint, 4)), True)
        await at('')
        await asyncio.sleep(0.2)
        await letters(page, 'a(')
        await asyncio.sleep(0.6)
        check('typing: none for a variable that is indexed', await page.ev(hint), None)
        # in the Command Window
        await page.ev("PL.app.cmd.focus(); 1")
        await letters(page, 'zeros(')
        got = await until(page, hint, 4)
        check('typing: in the Command Window too', (got or [[None]])[0][0], 'Z = zeros(n)')
        await key(page, 'Escape')
        check('typing: where Escape first sends it away, then empties the line', (await page.ev(hint), await page.ev('PL.app.cmd.ta.value')), (None, 'zeros('))
        await key(page, 'Escape')
        check('typing: so', await page.ev('PL.app.cmd.ta.value'), '')
        await page.ev("PL.util.store.set('hints', false); 1")
        await letters(page, 'zeros(')
        await asyncio.sleep(0.6)
        check('typing: turned off in Preferences, none comes', await page.ev(hint), None)
        await page.ev("PL.util.store.remove('hints'); 1")
        await key(page, 'Escape')
        # a word put together in an input method, which Enter ends: no command yet
        await letters(page, "s = '")
        await dead(page, 'か', 'Enter', '仮名', before='かな')
        check('typing: Enter that ends a word in an input method sends nothing', (await page.ev('PL.app.cmd.ta.value'), await page.ev("PL.app.ws.rows.some((r) => r.name === 's')")), ("s = '仮名", False))
        await letters(page, "';")
        await key(page, 'Enter')
        check('typing: the next one does', await until(page, "PL.app.ws.rows.filter((r) => r.name === 's').map((r) => r.value).join()", 5), "'仮名'")
    finally:
        await D.leave(page, 'typing')


# ---- debug -----------------------------------------------------------------------------------------------
async def sec_debug():
    page = await fresh()
    try:
        await page.ev("(async () => { await PL.engine.fs('write', { path: `${T.dir}/outer.m`, data: 'function r = outer(n)\\nk = n + 1;\\nr = inner(k) * 2;\\nr = r + 0;\\nend\\n' });"
                      " await PL.engine.fs('write', { path: `${T.dir}/inner.m`, data: 'function y = inner(x)\\nlocal = x * 10;\\ny = local + 1;\\nend\\n' });"
                      " await PL.engine.fs('write', { path: `${T.dir}/bad.m`, data: 'function r = bad(n)\\nm = n + 1;\\nr = [1 2 3](m);\\nq = [1 2 3];\\nr = q(m);\\nend\\n'.replace('r = [1 2 3](m);\\n', '') }); await PL.app.cd(T.dir); return 1; })()")
        await page.ev("PL.app.openFile(`${T.dir}/inner.m`).then((d) => PL.app.toggleBreakpoint(d, 3)).then(() => 1)")
        await command(page, 'base = 1;')
        tall = await page.ev("PL.app.showStrip('editor'), PL.app.stripEl.offsetHeight")
        await page.ev("PL.app.runCommand('v = outer(4);'); 1")
        await until(page, 'PL.app.debug && PL.app.debug.waitId', 10)
        stack = "[...PL.app.stackSel.options].map((o) => o.textContent)"
        names = "PL.app.ws.rows.map((r) => r.name)"
        check('debug: the functions running, the innermost first, the workspace at the end', (await page.ev(stack), await page.ev('PL.app.stackSel.selectedIndex')), (['inner: 3', 'outer: 3', 'base workspace'], 0))
        check('debug: the Workspace is the one of the function it stopped in', await page.ev(names), ['local', 'x'])
        shown = "[PL.app.runBtn, PL.app.runSelBtn, PL.app.publishBtn, PL.app.evalSelBtn, PL.app.contBtn, PL.app.quitBtn].map((b) => b.offsetParent !== null)"
        await page.ev("PL.app.showStrip('editor')")
        check('debug: on the EDITOR tab, what steps through a program where what starts one was', await page.ev(shown), [False, False, False, True, True, True])
        check('debug: so that the strip is no wider than a window of 1280 px, and no taller than before', await page.ev("(() => { const s = PL.app.stripEl, w = [...s.children].reduce((a, g) => a + g.offsetWidth, 12); return [w <= 1280, s.offsetHeight]; })()"), [True, tall])
        await page.ev("(() => { PL.app.stackSel.selectedIndex = 1; PL.app.stackSel.dispatchEvent(new Event('change')); return 1; })()")
        check('debug: the one that called it chosen: its variables', await until(page, f"{names}.includes('k') && {names}", 5), ['k', 'n'])
        check('debug: and its file, at the line of the call', await until(page, "PL.app.current.title === 'outer.m' && PL.app.current.editor.cursorLine()", 5), 3)
        async def prompt(text):
            await page.ev(f"PL.app.cmd.enter({json.dumps(text)}); 1")
            await until(page, '!PL.app.debug || PL.app.debug.waitId && !PL.app.debug.queue.length', 6)       # (it may end the stop)
            await asyncio.sleep(0.15)
            return await page.ev(D.OUTPUT)
        out = await prompt('k*100')
        check('debug: K>> works out there', 'ans =\n\n   500' in out[-60:], True) or print('   ', repr(out[-100:]))
        await prompt('dbup')
        check('debug: dbup goes on to the base workspace', (await until(page, f"{names}.includes('base') && {names}", 5), await page.ev('PL.app.stackSel.selectedIndex')), (['base'], 2))
        out = await prompt('dbup')
        check('debug: and no further', out.rstrip().endswith('This is the base workspace.'), True)
        await prompt('dbdown')
        await prompt('dbdown')
        check('debug: dbdown back', await until(page, f"{names}.includes('local') && {names}", 5), ['local', 'x'])
        await prompt('local = 7;')
        await page.ev("PL.app.dbg('continue'); 1")
        await idle(page)
        check('debug: it goes on from where it stopped, with what was changed there', await page.ev("W.ws('v')"), ['16', '1×1', 'double'])
        check('debug: the toolstrip\'s chooser goes with the stop, and Run is back', (await page.ev('PL.app.debugGroup.hidden'), await page.ev(shown)), (True, [True, True, True, False, False, False]))
        await page.ev("PL.app.clearAllBreakpoints(); 1")
        # what the page's buttons run while a program is stopped: at K>>, in the function's workspace
        await page.ev("(async () => { await PL.engine.fs('write', { path: `${T.dir}/other.m`, data: 'function y = other(x)\\nz = x + 100;\\ny = z*2;\\nend\\n' });"
                      " const o = await PL.app.openFile(`${T.dir}/other.m`); await PL.app.toggleBreakpoint(o, 3); const d = await PL.app.openFile(`${T.dir}/inner.m`); await PL.app.toggleBreakpoint(d, 3); return 1; })()")
        stop = 'PL.app.debug && PL.app.debug.waitId && !PL.app.evals.size && [PL.app.debug.file.split("/").pop(), PL.app.debug.line]'
        await page.ev("PL.app.runCommand('v = outer(4)'); 1")
        await until(page, stop, 10)
        said = await page.ev(f"(async () => {{ const n = {D.OUTPUT}.length; const e = PL.app.current.editor; e.ta.setSelectionRange(e.value.indexOf('x * 10'), e.value.indexOf('x * 10') + 6); PL.app.evalSelBtn.click(); await new Promise((r) => setTimeout(r, 600)); return {D.OUTPUT}.slice(n); }})()")
        check('debug: Run Selection works out the selection there', said, 'K>> x * 10\nans =\n\n    50\n\n')
        r = await page.ev("PL.app.runCommand('mine = local + 1;', { silent: true }).then((r) => [r.ok, W.ws('mine')])")
        check('debug: what the page runs for itself too, unseen', r, [True, ['51', '1×1', 'double']])
        r = await page.ev("PL.app.runCommand('cd ..', { silent: true }).then(() => PL.app.cwd === T.dir.slice(0, T.dir.lastIndexOf('/')))")
        check('debug: a folder gone to at K>> is the Current Folder at once', r, True)
        await page.ev("PL.app.runCommand(`cd('${T.dir}')`, { silent: true }).then(() => 1)")
        # a program run there that stops in its turn
        await page.ev("PL.app.cmd.enter('k = other(2);'); 1")
        check('debug: a program run at K>> stops at a breakpoint of its own', (await until(page, 'PL.app.debug && PL.app.debug.line === 3 && PL.app.debug.waitId && PL.app.debug.file.endsWith("other.m")', 8), await page.ev(names), await page.ev(stack)),
              (True, ['x', 'z'], ['other: 3', 'inner: 3', 'outer: 3', 'base workspace']))
        await page.ev("PL.app.dbg('continue'); 1")
        check('debug: when it has ended, the program that was stopped is so again, with what it was called for', (await until(page, stop + '.join() === "inner.m,3"', 8), await until(page, f"{names}.includes('k') && W.ws('k')", 4), await page.ev("PL.app.current.editor.arrow")),
              (True, ['204', '1×1', 'double'], 3))
        await page.ev("PL.app.cmd.enter('k = other(3);'); 1")
        await until(page, 'PL.app.debug && PL.app.debug.waitId && PL.app.debug.file.endsWith("other.m")', 8)
        await page.ev("PL.app.dbg('quit'); 1")
        check('debug: Quit Debugging ends the inner one alone', (await until(page, stop + '.join() === "inner.m,3"', 8), await page.ev("W.ws('k')[0]")), (True, '204'))
        await page.ev("PL.app.dbg('stepin'); 1")
        check('debug: a step from the last line of a function goes on in the one that called it', await until(page, stop + '.join() === "outer.m,4"', 6), True)
        await page.ev("PL.app.clearAllBreakpoints(); 1")
        r = await page.ev("PL.app.runCommand('t = other(1);', { silent: true }).then((r) => [r.ok, W.ws('t')[0]])")
        check('debug: after a step, a program run at K>> is not stepped through', (r, await until(page, stop, 4)), ([True, '202'], ['outer.m', 4]))
        await page.ev("PL.app.openFile(`${T.dir}/other.m`).then((o) => PL.app.toggleBreakpoint(o, 3)).then(() => PL.app.cmd.enter('t = other(5);')); 1")
        await until(page, 'PL.app.debug && PL.app.debug.waitId && PL.app.debug.line === 3 && PL.app.debug.file.endsWith("other.m")', 8)
        await page.ev('PL.app.interrupt(); 1')
        check('debug: Stop ends them all', (await until(page, '!PL.engine.busy', 6), await page.ev('[PL.app.debug, PL.app.evals.size, PL.app.cmd.prompt.textContent]')), (True, [None, 0, '>> ']))
        await page.ev("PL.app.clearAllBreakpoints(); 1")
        # keyboard, typed in the Command Window: a stop in no file
        docs = await page.ev('PL.app.docs.length')
        await page.ev("document.querySelectorAll('.pl-toast').forEach((t) => t.remove()); PL.app.cmd.enter('keyboard'); 1")
        await until(page, 'PL.app.debug && PL.app.debug.waitId', 6)
        out = await prompt('at = 3; dbcont')
        await idle(page)
        check('debug: keyboard in the Command Window stops in no file; dbcont after another command goes on', (await page.ev("[document.querySelectorAll('.pl-toast').length, PL.app.docs.length, W.ws('at')[0], PL.app.cmd.prompt.textContent]")), [0, docs, '3', '>> '])
        # the keyboard: with real keys, nothing given it in between
        at = "(() => { const a = document.activeElement, d = PL.app.current; return a === PL.app.cmd.ta ? 'the prompt' : d && d.editor && a === d.editor.ta ? d.title : a === PL.app.stackSel ? 'the list' : a.tagName; })()"

        async def enter(text):
            await page.call('Input.insertText', {'text': text}, session=page.sid)
            await page.key('Enter', text='\r')

        await page.ev("PL.app.openFile(`${T.dir}/inner.m`).then((d) => PL.app.toggleBreakpoint(d, 3)).then(() => 1)")
        await until(page, f"{at} === 'inner.m'", 5)
        await page.ev('PL.app.cmd.focus(); 1')
        await enter('outer(4);')
        await until(page, stop + '.join() === "inner.m,3"', 8)
        await asyncio.sleep(0.4)
        stays = await page.ev(at)
        await enter('local*2')
        check('debug: started at the prompt, a program that stops leaves the keyboard there: what is typed next is for K>>, and not in the file',
              (stays, await until(page, f"/ans =\\n\\n +100/.test({D.OUTPUT}.slice(-40))", 5), await page.ev("PL.app.docs.filter((d) => d.dirty).length")), ('the prompt', True, 0))
        await enter('dbup')
        await until(page, "PL.app.current.title === 'outer.m'", 5)
        await asyncio.sleep(0.3)
        check('debug: ... and a workspace gone up to', await page.ev(at), 'the prompt')
        await page.ev("(() => { const s = PL.app.stackSel; s.focus(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })); s.selectedIndex = 0; s.dispatchEvent(new Event('change')); return 1; })()")
        await until(page, "PL.app.current.title === 'inner.m'", 5)
        await asyncio.sleep(0.3)
        check('debug: ... one chosen in the list by the keys leaves it in the list', await page.ev(at), 'the list')
        await page.ev("PL.app.clearAllBreakpoints(); PL.app.cmd.focus(); 1")
        await enter('dbcont')
        await idle(page)
        await page.ev("PL.app.openFile(`${T.dir}/outer.m`).then((d) => PL.app.toggleBreakpoint(d, 2)).then(() => 1)")
        await until(page, f"{at} === 'outer.m'", 5)
        await page.key('F5')
        await until(page, stop + '.join() === "outer.m,2"', 8)
        await asyncio.sleep(0.4)
        check('debug: started in the Editor, it leaves the keyboard in that', await page.ev(at), 'outer.m')
        await page.ev("PL.app.clearAllBreakpoints(); PL.app.dbg('quit'); 1")
        await idle(page)
        # stop on errors
        pressed = "PL.app.stopErrBtn.getAttribute('aria-pressed')"
        await page.ev("PL.app.stopErrBtn.click(); 1")
        await idle(page)
        await page.ev("PL.app.runCommand('w = bad(5);'); 1")
        await until(page, 'PL.app.debug && PL.app.debug.waitId', 10)
        check('debug: Stop on Errors: stopped where the error is, with its variables', (await page.ev(pressed), await page.ev(stack), await page.ev(names)), ('true', ['bad: 4', 'base workspace'], ['m', 'n', 'q']))
        await page.ev("PL.app.dbg('quit'); 1")
        await idle(page)
        await command(page, 'dbclear if error')
        check('debug: turned off by a command, the button says so', await page.ev(pressed), 'false')
        await command(page, 'dbstop if error')
        check('debug: and on', await page.ev(pressed), 'true')
        await reload(page)
        await until(page, f"{pressed} === 'true'", 5)
        out = await command(page, 'dbstatus')
        check('debug: kept for the next visit', (await page.ev(pressed), 'Stop if error.' in out), ('true', True))
        await page.ev('PL.app.setStopOnErrors(false); 1')
        await idle(page)
    finally:
        await D.leave(page, 'debug')


# ---- publish ---------------------------------------------------------------------------------------------
REPORT = r"""%% A *short* report
% The curve $y = x^2$, and <b>no tag</b>.
%
% * one
% * two

n = 3

%% Drawn
x = linspace(0, 1, 5);
plot(x, x.^2)

%% The end
disp(twice(n))

function y = twice(x)
y = 2*x;
end
"""


async def sec_publish():
    page = await fresh()
    try:
        await page.ev(DIALOGS)
        await page.ev("PL.app.cd(T.dir).catch(() => 0)")
        await page.ev(f"T.open('rep.m', {json.dumps(REPORT)})")
        await page.ev("PL.app.cd(T.dir)")
        await page.ev("PL.app.publishBtn.click(); 1")
        doc = "PL.app.current.shown.frame.contentDocument"
        ok = await until(page, f"PL.app.current.kind === 'page' && {doc} && {doc}.readyState === 'complete' && {doc}.querySelector('footer') && {doc}.images[0].naturalWidth > 0", 20)
        check('publish: the program run and its page shown in a tab', ok, True)
        check('publish: its title, sections, list and text', await page.ev(f"(() => {{ const d = {doc}; return [d.title, d.querySelector('h1').innerHTML, [...d.querySelectorAll('h2')].map((h) => h.textContent), [...d.querySelectorAll('li')].map((h) => h.textContent), d.querySelector('p').textContent.includes('<b>no tag</b>'), d.querySelectorAll('p b').length]; }})()"),
              ['A short report', 'A <strong>short</strong> report', ['Drawn', 'The end'], ['one', 'two'], True, 0])
        check('publish: a formula drawn by the browser', await page.ev(f"(() => {{ const m = {doc}.querySelector('math msup'); const r = m && m.getBoundingClientRect(); return !!r && r.width > 5 && r.height > 5; }})()"), True)
        check('publish: what each section printed, under its code', await page.ev(f"[...{doc}.querySelectorAll('pre')].map((p) => p.className + ': ' + p.textContent.trim().replace(/\\s+/g, ' '))"),
              ['code: n = 3', 'out: n = 3', 'code: x = linspace(0, 1, 5); plot(x, x.^2)', 'code: disp(twice(n))', 'out: 6'])
        img = await page.ev(f"(() => {{ const i = {doc}.images[0]; return [{doc}.images.length, i.naturalWidth / i.width, i.src.startsWith('data:image/png')]; }})()")
        check('publish: its figure as a picture in the page, sharp', img, [1, 2, True])
        check('publish: the figure\'s own window closed again', await page.ev('PL.app.figures.wins.size'), 0)
        check('publish: nothing of a page can run in its frame', await page.ev("(PL.app.current.shown.frame.sandbox + '').includes('allow-scripts')"), False)
        check('publish: the page is one file in the folder html', await page.ev("PL.engine.fs('read', { path: `${T.dir}/html/rep.html` }).then((t) => [t.startsWith('<!doctype html>'), /<script/i.test(t), /src=\"(?!data:)/.test(t)])"), [True, False, False])
        check('publish: the variables are in the workspace, as after a run', await page.ev("W.ws('n')"), ['3', '1×1', 'double'])
        got = await page.ev("(async () => { const dl = PL.util.download; let g; PL.util.download = (n, b) => { g = [n, b.size > 5000]; }; [...PL.app.current.shown.el.querySelectorAll('button')].find((b) => b.textContent === 'Download').click(); await T.wait(300); PL.util.download = dl; return g; })()")
        check('publish: downloaded as one file', got, ['rep.html', True])
        # again, with a mistake in it
        await page.ev("(() => { PL.app.showDoc(T.doc('rep.m')); const e = T.ed('rep.m'); e.value = e.value.replace('plot(x, x.^2)', 'plt(x)'); e.emit('change', e.value); PL.app.openReport(`${T.dir}/html/rep.html`); return 1; })()")
        await page.ev("[...PL.app.current.shown.el.querySelectorAll('button')].find((b) => b.textContent === 'Publish again').click(); 1")
        err = await until(page, f"PL.app.current.kind === 'page' && {doc}.querySelector('.err') && [{doc}.querySelector('.err').textContent.includes(\"Unrecognized function or variable 'plt'.\"), {doc}.querySelector('.note').textContent, PL.app.docs.filter((d) => d.kind === 'page').length]", 15)
        check('publish: again from its tab, saved first: an error is in the page, which says it ended there', err, [True, 'The program stopped here; what follows was not run.', 1])
        check('publish: and the error names the line of the file', await page.ev(f"/Error in rep \\(line 11\\)/.test({doc}.querySelector('.err').textContent)"), True)
        # a page of the folder; the help
        await page.ev("PL.engine.fs('write', { path: `${T.dir}/other.html`, data: '<h1>Hello</h1><script>parent.hacked = 1; document.body.innerHTML = \"run\"</script>' }).then(() => PL.app.folder.refresh()).then(() => { PL.app.folder.open(W.item('other.html')); return 1; })")
        check('publish: an HTML file of the folder is shown, and no script of its runs', (await until(page, f"PL.app.current.title === 'other.html' && {doc}.querySelector('h1') && {doc}.querySelector('h1').textContent", 6), await page.ev('window.hacked === undefined')), ('Hello', True))
    finally:
        await D.leave(page, 'publish')


# ---- import ----------------------------------------------------------------------------------------------
async def sec_import():
    page = await fresh()
    try:
        await page.ev(DIALOGS)
        await page.ev("(async () => { await PL.engine.fs('write', { path: `${T.dir}/sv.csv`, data: 'Station 5\\ntid;fl\\u00f6de;plats\\n0;1,25;A\\n1;1 234,5;B\\n2;3,75;A\\n' }); await PL.engine.fs('write', { path: `${T.dir}/num.txt`, data: '1 2.5\\n3 4.5\\n' }); await PL.app.cd(T.dir); await PL.app.folder.refresh(); return 1; })()")
        cmd = "(document.querySelector('.pl-imp-cmd') || {}).textContent"
        cells = "[...document.querySelectorAll('.pl-imp-grid tbody tr')].map((r) => [...r.cells].slice(1).map((c) => c.textContent))"
        await page.ev("PL.app.importFile(`${T.dir}/sv.csv`); 1")
        got = await until(page, f"document.querySelectorAll('.pl-imp-grid tbody tr').length === 3 && {cells}", 10)
        check('import: a file of semicolons and decimal commas is shown as it will be read', got, [['0', '1.25', 'A'], ['1', '1234.5', 'B'], ['2', '3.75', 'A']])
        labels = "[...document.querySelectorAll('.pl-imp select')].filter((s) => s.offsetParent).map((s) => s.selectedOptions[0].textContent)"
        check('import: what the file says itself: its columns, its decimal sign, the lines over them', (await page.ev(labels), await page.ev("document.querySelector('.pl-imp input[type=number]').placeholder")), (['a table', 'found: semicolons', 'found: comma'], '1'))
        check('import: the command that reads it', await page.ev(cmd), "sv = readtable('sv.csv');")
        await page.ev("(() => { const s = document.querySelector('.pl-imp select'); s.value = 'matrix'; s.dispatchEvent(new Event('change')); return 1; })()")
        check('import: read as numbers instead', await until(page, f"/readmatrix/.test({cmd}) && {cells}.length && {cells}[1][2] !== 'B' && [{cmd}, {cells}[1]]", 6), ["sv = readmatrix('sv.csv');", ['1', '1234.5', 'NaN']])
        await page.ev("(() => { const s = [...document.querySelectorAll('.pl-imp select')].find((x) => /Decimal/.test(x.getAttribute('aria-label'))); s.value = '.'; s.dispatchEvent(new Event('change')); return 1; })()")
        check('import: what is chosen is in the command', await until(page, f"/Decimal/.test({cmd}) && {cmd}", 6), "sv = readmatrix('sv.csv', 'DecimalSeparator', '.');")
        await page.ev("(() => { for (const s of [...document.querySelectorAll('.pl-imp select')].filter((x) => x.offsetParent)) { s.value = s.options[0].value; s.dispatchEvent(new Event('change')); } const n = document.querySelector('.pl-imp input[type=text]'); n.value = 'flow'; n.dispatchEvent(new Event('input')); return 1; })()")
        await until(page, f"{cmd} === \"flow = readtable('sv.csv');\"", 6)
        await page.ev("W.answer('Import')")
        check('import: imported by that command, under the name given', (await until(page, "W.ws('flow')", 8), "flow = readtable('sv.csv');" in await page.ev(D.OUTPUT)), (['[3×3 table]', '3×3', 'table'], True))
        check('import: with the numbers as numbers', await value(page, "flow{:, 2}'"), '1.25\t1234.5\t3.75')
        await page.ev("PL.app.importFile(`${T.dir}/sv.csv`); 1")
        await until(page, cmd, 6)
        await page.ev("(() => { const n = document.querySelector('.pl-imp input[type=text]'); n.value = 'flow'; n.dispatchEvent(new Event('input')); return 1; })()")
        await page.ev("W.answer('Import')")
        check('import: a name in use asks', await until(page, 'W.asked()', 6), 'Replace the variable')
        await page.ev("W.answer('Cancel')")
        # another way to read it chosen, and the button pressed at once
        await page.ev("PL.app.importFile(`${T.dir}/sv.csv`); 1")
        await until(page, cmd, 6)
        await page.ev("(() => { const n = document.querySelector('.pl-imp input[type=text]'), s = document.querySelector('.pl-imp select'); n.value = 'quick'; s.value = 'matrix'; s.dispatchEvent(new Event('change')); W.answer('Import'); return 1; })()")
        check('import: what was chosen just before the press counts', await until(page, "W.ws('quick')", 8), ['[0,1.2500,NaN;1,1.2345e+03,NaN;2,3.7500,NaN]', '3×3', 'double'])
        check('import: the data shown is let go with the window', await page.ev("PL.engine.call('var_view', '\\u0000import', 0, 0, 1, 1, '{}').then((v) => !!v.error)"), True)
        # numbers alone; a spreadsheet of two sheets
        await page.ev("PL.app.importFile(`${T.dir}/num.txt`); 1")
        check('import: numbers alone are a matrix', await until(page, f"/num/.test({cmd}) && {cmd}", 8), "num = readmatrix('num.txt');")
        await page.ev("W.answer('Cancel')")
        await command(page, "xlswrite('book.xlsx', {'a', 'b'; 1, 2.5}, 'First'); xlswrite('book.xlsx', magic(3), 'Second');")
        await page.ev("PL.app.folder.refresh().then(() => { PL.app.folder.open(W.item('book.xlsx')); return 1; })")
        check('import: a spreadsheet opened from the folder', await until(page, f"document.querySelectorAll('.pl-imp-grid tbody tr').length && [{cmd}, {cells}]", 8), ["book = readtable('book.xlsx');", [['1', '2.5']]])
        await page.ev("(() => { const s = [...document.querySelectorAll('.pl-imp select')].find((x) => x.getAttribute('aria-label') === 'Sheet'); s.value = 'Second'; s.dispatchEvent(new Event('change')); return 1; })()")
        check('import: another of its sheets', await until(page, f"/Second/.test({cmd}) && {cells}.length === 3 && {cells}", 6), [['8', '1', '6'], ['3', '5', '7'], ['4', '9', '2']])
        await page.ev("W.answer('Import')")
        check('import: brought in', await until(page, "W.ws('book')", 8), ['[8,1,6;3,5,7;4,9,2]', '3×3', 'double'])
        # a file that is not what its name says
        await page.ev("PL.engine.fs('write', { path: `${T.dir}/broken.xlsx`, data: 'not a spreadsheet' }).then(() => { PL.app.importFile(`${T.dir}/broken.xlsx`); return 1; })")
        check('import: a damaged file is said to be one', bool(await until(page, "document.querySelector('.pl-imp-said.is-err') && document.querySelector('.pl-imp-said').textContent", 6)), True)
        await page.ev("W.answer('Cancel')")
    finally:
        await D.leave(page, 'import')


# ---- tabs ---------------------------------------------------------------------------------------------
async def sec_tabs():
    page = await fresh()
    try:
        await page.ev("(async () => { for (let i = 1; i < 13; i++) await PL.engine.fs('write', { path: `${T.dir}/measurement_${i}.m`, data: `% file ${i}\\nx = ${i};\\n` }); "
                      "for (let i = 1; i < 4; i++) await PL.app.openFile(`${T.dir}/measurement_${i}.m`); return 1; })()")
        group = "PL.app.current.view.closest('.pl-dk-group')"
        whole = (f"(() => {{ const g = {group}, v = PL.app.current.view.getBoundingClientRect(), a = g.getBoundingClientRect(), b = PL.app.current.tab.getBoundingClientRect(), s = g.querySelector('.pl-dk-tabs').getBoundingClientRect(); "
                 "return [Math.abs(v.width - a.width) < 4 && Math.abs(v.left - a.left) < 4, b.left >= s.left - 1 && b.right <= s.right + 1]; })()")
        lists = f"!{group}.querySelector('.pl-dk-all').hidden"
        await asyncio.sleep(0.2)
        check('tabs: a few files: no list of them needed', await page.ev(lists), False)
        await page.ev("(async () => { for (let i = 4; i < 13; i++) await PL.app.openFile(`${T.dir}/measurement_${i}.m`); return 1; })()")
        await asyncio.sleep(0.3)
        check('tabs: more than fit in the row: the file is as wide as its window, its tab in view', await page.ev(whole), [True, True])
        check('tabs: and there is a list of them', await until(page, lists, 3), True)
        await page.ev(f"{group}.querySelector('.pl-dk-all').click()")
        check('tabs: with all of them, the one shown ticked', await page.ev("(() => { const m = [...document.querySelectorAll('.pl-menu button')].filter((b) => /measurement/.test(b.textContent)); return [m.length, m.filter((b) => /^✓/.test(b.textContent)).map((b) => b.textContent.slice(1))]; })()"), [12, ['measurement_12.m']])
        await page.ev("W.pick('measurement_2.m')")
        await asyncio.sleep(0.2)
        check('tabs: one picked there is shown, its tab in view', (await page.ev('PL.app.current.title'), await page.ev(whole)), ('measurement_2.m', [True, True]))
        x, y = await page.ev(f"(() => {{ const r = {group}.querySelector('.pl-dk-tabs').getBoundingClientRect(); return [r.left + 60, r.top + 14]; }})()")
        was = await page.ev(f"{group}.querySelector('.pl-dk-tabs').scrollLeft")
        await page.call('Input.dispatchMouseEvent', {'type': 'mouseWheel', 'x': x, 'y': y, 'deltaX': 0, 'deltaY': 240}, session=page.sid)
        check('tabs: the wheel over the row scrolls it', await until(page, f"{group}.querySelector('.pl-dk-tabs').scrollLeft > {was + 100}", 3), True)
        await page.ev("(() => { for (const d of PL.app.docs.filter((d) => /_([4-9]|1\\d)\\.m$/.test(d.key))) PL.app.closeDoc(d); return 1; })()")
        check('tabs: closed until they fit: the list goes', await until(page, f'!({lists})', 3), True)
    finally:
        await D.leave(page, 'tabs')


# ---- labels -------------------------------------------------------------------------------------------
# the texts of a figure as they are drawn, with their style: [text, 'bold italic', size, colour as rgb of 0 to 255]
DRAWN = r"""(() => {
  const w = [...PL.app.figures.wins.values()].pop();
  const rec = new PL.figureExport.Recorder(600, 450);
  new PL.FigureRenderer().draw(rec, w.fig, 600, 450);
  return rec.ops.filter((o) => o.op === 'text').map((o) => [o.text, `${o.font.bold ? 'bold' : ''} ${o.font.italic ? 'italic' : ''}`.trim(), Math.round(o.font.size * 100) / 100, o.paint.color.slice(0, 3).map((x) => Math.round(x * 255)).join(' ')]);
})()"""


async def sec_labels():
    page = await fresh()
    try:
        async def drawn(code):
            await command(page, f'close all; plot(1:3); {code}')
            await until(page, 'PL.app.figures.wins.size === 1', 5)
            return await page.ev(DRAWN)
        got = await drawn(r"title('T (\circC)'); xlabel('{\itAe}^{-\alpha\itt}sin\beta{\itt}'); ylabel('\bfHead\rm, plain');")
        texts = [t[0] for t in got]
        check('labels: \\circC is a degree sign and a C', 'T (°C)' in texts, True)
        k = texts.index('Ae')
        check('labels: \\itAe is Ae in italics, up to the end of its group; the raised text smaller', [t[:2] for t in got[k:k + 5]] + [got[k + 1][2] / got[k][2]],
              [['Ae', 'italic'], ['-α', ''], ['t', 'italic'], ['sinβ', ''], ['t', 'italic'], 0.72])
        k = texts.index('Head')
        check('labels: \\bf and \\rm', [t[1] for t in got[k:k + 2]], ['bold', ''])
        got = await drawn(r"title('\color{red}hot \color[rgb]{0 0.4 1}cold', 'FontWeight', 'normal'); text(1.5, 2, '\fontsize{20}big {\fontsize{8}small} big'); xlabel('\alpha_1 = 2, x^2_{max}');")
        by = {t[0]: t for t in got}
        check('labels: \\color, by name and by numbers', (by['hot '][3], by['cold'][3]), ('255 0 0', '0 102 255'))
        check('labels: \\fontsize, in points, ends with its group', (by['big '][2], by['small'][2], by[' big'][2]), (25, 10, 25))
        check('labels: ^ and _ take one letter, or a group', [t[0] for t in got if t[0] in ('α', '1', ' = 2, x', '2', 'max')][-5:], ['α', '1', ' = 2, x', '2', 'max'])
        got = await drawn(r"title('\left( \frac{a}{b} \right)\, \mathbf{F}', 'Interpreter', 'latex'); xlabel('\alpha_1 \bf', 'Interpreter', 'none'); xline(2, '--', '\alpha = 2'); yline(2, ':', '\beta_1', 'Interpreter', 'none');")
        texts = [t[0] for t in got]
        check('labels: LaTeX: brackets that grow, thin spaces, bold', ''.join(t for t in texts if t in ('( a/b )', '( a/b )  ', 'F') or t.startswith('( ')), '( a/b )  F')
        check("labels: as typed with Interpreter 'none', on a line's label too", ('\\alpha_1 \\bf' in texts, '\\beta_1' in texts), (True, True))
        check('labels: the label of xline is read like any other', 'α = 2' in texts, True)
        got = await drawn(r"xticks(1:3); xticklabels({'0', '\pi/2', '\pi'}); title('\constructor{x} } { \inf \unknown');")
        texts = [t[0] for t in got]
        check('labels: ticks too', ('π/2' in texts, 'π' in texts), (True, True))
        check('labels: names that are none, brackets that do not match: a text all the same', any('unknown' in t for t in texts), True)
        await command(page, 'close all')
    finally:
        await D.leave(page, 'labels')


# ---- phone --------------------------------------------------------------------------------------------
async def sec_phone():
    page = await fresh(width=390, height=844, mobile=True)
    try:
        await page.ev(DIALOGS)
        await page.ev("(async () => { await PL.engine.fs('write', { path: `${T.dir}/wall.m`, data: '%% Wall\\nx = 1:3;\\ny = x.^2;\\n' }); await PL.engine.fs('write', { path: `${T.dir}/data.csv`, data: 'time;flow\\n0;1,25\\n1;1,75\\n' }); await PL.app.cd(T.dir); return 1; })()")
        # what of the group with a thing is in the desktop's view, as a share of what could be; and whether the page is wider than the screen
        seen = "((e) => { const a = e.closest('.pl-dk-group').getBoundingClientRect(), b = PL.app.dock.host.getBoundingClientRect(); return Math.round((Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) / Math.min(a.height, b.height) * 10) / 10; })"
        narrow = "document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.pl-dk-group')].every((g) => [...g.querySelectorAll('.pl-dk-views > *')].every((v) => v.hidden || v.getBoundingClientRect().width <= g.getBoundingClientRect().width))"
        check('phone: the page begins at the Command Window', await page.ev(f'{seen}(PL.app.cmd.el)') >= 0.7, True)
        await page.ev("PL.app.openFile(`${T.dir}/wall.m`).then(() => 1)")
        check('phone: a file that is opened is brought into view', await until(page, f'{seen}(PL.app.current.view) >= 0.7', 3), True)
        await command(page, 'A = magic(4);')
        await page.ev("W.open('A')")
        check('phone: so is a variable', await page.ev(f'{seen}(PL.app.current.view)') >= 0.7, True)

        async def tap(where):
            x, y = await page.ev(where)
            await page.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]}, session=page.sid)
            await page.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}, session=page.sid)
        await tap('W.at(1, 1)')
        check('phone: a tap takes a cell, and no more', (await until(page, "JSON.stringify(W.active()) === '[1,1]'", 3), await page.ev('W.g().editing')), (True, False))
        await asyncio.sleep(0.6)       # (soon after it another would be the second of two)
        await tap('W.at(1, 1)')
        await tap('W.at(1, 1)')
        check('phone: two taps type in it, its number there', await until(page, 'W.g().editing && W.g().ta.value', 3), '11')
        check('phone: in letters the phone does not zoom in on', await page.ev("parseFloat(getComputedStyle(W.g().ta).fontSize) >= 16"), True)
        await letters(page, '7.5')
        await key(page, 'Enter')
        await settle(page)
        check('phone: and it is taken', await value(page, 'A(2,2)'), '7.5')
        await page.ev("PL.app.findFiles(); 1")
        await until(page, "document.activeElement.matches('.pl-viewbar input')", 3)
        await letters(page, 'x')
        check('phone: Find Files finds', bool(await until(page, "PL.app.current.view.querySelectorAll('.pl-hits .hit, .pl-found .hit, .hit').length > 0", 5)), True)
        check('phone: nothing wider than the screen', await page.ev(narrow), True)
        await command(page, "profile on; wall; profile off; profile viewer; publish('wall.m');")
        await until(page, "PL.app.docs.some((d) => /^page:/.test(d.key))", 15)
        check('phone: nor the profiler and a report', await page.ev(narrow), True)
        await page.ev("PL.app.importFile(`${T.dir}/data.csv`); 1")
        await until(page, "document.querySelectorAll('.pl-imp-grid tbody tr').length === 2", 10)
        check('phone: the import window fits, its fields of one height and not zoomed in on',
              await page.ev("(() => { const d = W.top().getBoundingClientRect(), f = [...W.top().querySelectorAll('.pl-imp-set input:not([type=checkbox]), .pl-imp-set select')].filter((e) => e.offsetParent); "
                            "return [d.left >= 0 && d.right <= innerWidth && d.top >= 0 && d.bottom <= innerHeight, new Set(f.map((e) => Math.round(e.getBoundingClientRect().height))).size, f.every((e) => parseFloat(getComputedStyle(e).fontSize) >= 16)]; })()"),
              [True, 1, True])
        await page.ev("W.answer('Cancel')")
        await page.ev("(() => { const b = [...document.querySelectorAll('.pl-dialog')]; PL.app.showTab(PL.app.toolTabs.ws); return b.length; })()")
        check('phone: the Workspace asked for is brought into view', await until(page, f'{seen}(PL.app.pWs) >= 0.7', 3), True)
        await reload(page)
        check('phone: loaded again with files open, the page begins at the Command Window', (await page.ev(f'{seen}(PL.app.cmd.el)') >= 0.7, await page.ev("PL.app.docs.some((d) => /wall\\.m$/.test(d.key))")), (True, True))
    finally:
        await D.leave(page, 'phone')


# ---- start --------------------------------------------------------------------------------------------
EARLY = r"""document.addEventListener('DOMContentLoaded', () => setTimeout(() => {
  window.__state = PL.engine.state;
  const d = new DataTransfer();
  d.items.add(new File(['early = 42;\n'], 'early_bird.m', { type: 'text/plain' }));
  for (const k of ['dragenter', 'dragover', 'drop']) (document.querySelector('.pl-dk-views') || document.body).dispatchEvent(new DragEvent(k, { dataTransfer: d, bubbles: true, cancelable: true, clientX: 700, clientY: 400 }));
  PL.app.runCommand('y = 7;');
}, 0));"""


async def sec_start():
    page = await cdp.open_page('about:blank', own=True)
    page.boxes = []
    try:
        await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': EARLY}, session=page.sid)
        await page.call('Page.navigate', {'url': f'{D.BASE}/pylab.html'}, session=page.sid)
        await asyncio.sleep(0.5)
        check('start: the engine', await cdp.wait_engine(page), 'ready')
        await page.ev(D.HELPERS)
        check('start: a page that has just appeared is already starting Python', await page.ev('window.__state'), 'loading')
        check('start: a file dropped on it then is opened once Python is there', await until(page, "PL.app.docs.some((d) => /early_bird\\.m$/.test(d.key))", 10), True)
        check('start: a command given then runs', await until(page, "(PL.app.ws.rows.find((r) => r.name === 'y') || {}).value === '7'", 10), True)
        check('start: the workspace is kept under the tab\'s name', await page.ev("PL.engine.keeps.tab === sessionStorage.getItem('pylab.tab') && PL.engine.keeps.tab.length > 8"), True)
        await page.ev("PL.engine.fs('remove', { path: '/home/user/early_bird.m' }).then(() => 1)")
    finally:
        await D.leave(page, 'start')


SECTIONS = {'grid': sec_grid, 'rows': sec_rows, 'kinds': sec_kinds, 'late': sec_late, 'files': sec_files, 'checks': sec_checks, 'session': sec_session, 'views': sec_views, 'panels': sec_panels, 'typing': sec_typing, 'debug': sec_debug, 'publish': sec_publish, 'import': sec_import,
            'tabs': sec_tabs, 'labels': sec_labels, 'phone': sec_phone, 'start': sec_start}


if __name__ == '__main__':
    sys.exit(asyncio.run(cdp.run_parts(SECTIONS, check)))

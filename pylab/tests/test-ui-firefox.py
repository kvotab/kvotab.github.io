#!/usr/bin/env python3
"""pylab.html in Firefox: what Firefox itself does with a key, a wheel, the clipboard and a picture.

The other suites run in Firefox too (firefox.py), but they give the page its
keys and pastes directly. Here they come the way a person's do, through
Firefox's own window, which may take them before the page does or do something
of its own with what the page has left:

- keys: the desktop's keys are the page's: Firefox's own Find, Save and Open,
  its reload and its bookmarks stay shut.
- grid: / and ' typed in the Variables view begin a cell (Firefox's quick
  find opens at them elsewhere); cells copied and pasted by ⌘C and ⌘V.
- workspace: ⌘V there makes a variable, though Firefox gives a paste outside
  of a field to where a text was marked last.
- box: the small box "Paste" that Firefox shows before a page may read the
  clipboard: pressed, and closed, for the Workspace's menu, the Variables
  view's button and a program.
- wheel: the wheel told in lines, as on Windows and Linux: a plot, the
  Command Window, the Variables view.
- letters: with Zoom Text Only the lines of the Editor, their numbers and
  the place typed at stay together, and the same lines in view.
- translated: the page translated by Firefox (its own code, with a translator
  that only makes capitals): code, names and values stay as they are.
- noise: with privacy.resistFingerprinting a page reads noise from a canvas:
  a picture of a figure is refused and the reason said, an SVG is right all
  the same, and the picture is once the site is allowed to.
- print: ⌘P, and what Firefox's print window then shows: a program on the
  sheets it needs, a figure, a published page. Nothing is printed.
- keep: at the first save Firefox asks the person whether the site may keep
  its files, and only then.

Start a server on the repository root and Firefox,

    python3 resources/tests/serve.py 8811 &
    python3 pylab/tests/firefox.py 9311 &

on PYLAB_HTTP_PORT and PYLAB_CDP_PORT (defaults 8811 and 9311), then

    python3 pylab/tests/test-ui-firefox.py --jobs 4    # under a minute
    python3 pylab/tests/test-ui-firefox.py keys box    # the ones named

Exit status 0 when every check passes.
"""
import asyncio
import json
import sys
import urllib.request

from cdp import BASE, CDP, Checks, open_page, run_parts, until, wait_engine

check = Checks()
MOD = 'Meta' if sys.platform == 'darwin' else 'Control'
# The Command Window writes in the next animation frame: write what is pending.
OUTPUT = '(() => { const c = PL.app.cmd; if (c.pendingRuns && c.pendingRuns.length) { cancelAnimationFrame(c._raf); c._flush(); } return c.out.textContent; })()'
DIALOG = "document.querySelector('.pl-dialog')?.textContent || ''"
TOAST = "document.querySelector('.pl-toast')?.textContent || ''"
ROWS = "PL.app.ws.rows.map((r) => `${r.name} ${r.value}`).join(', ')"


async def fresh(**settings):
    """A page with its engine started, in a Firefox of its own with these settings."""
    page = await open_page(f'{BASE}/robots.txt', own=True)
    for name, value in settings.items():
        await page.call('Firefox.set', {'name': name, 'value': value}, session=page.sid)
    await page.call('Page.navigate', {'url': f'{BASE}/pylab.html'}, session=page.sid)
    if await wait_engine(page) != 'ready':
        await page.close()
        raise RuntimeError('the engine did not start')
    await page.ev("window.sameVisit = true; 1")
    return page


async def leave(page, name):
    check(f'{name}: no script errors', page.errors, [])
    await page.close()


async def window(page, do, *args):
    r = await page.call('Firefox.window', {'do': do, 'with': args}, session=page.sid)
    if 'error' in r:
        raise RuntimeError(f'{do}: {r["error"]["message"]}')
    return r['result']['value']


async def key(page, name, *held):
    await window(page, 'key', name, *held)


async def command(page, code):
    await page.ev(f'PL.app.runCommand({json.dumps(code)}).then(() => 1)', timeout=180)
    await until(page, '!PL.engine.busy')
    await asyncio.sleep(0.2)
    return await page.ev(OUTPUT)


async def middle(page, element):
    return await page.ev(f"(() => {{ const e = {element}; if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x + Math.min(40, r.width / 2)), Math.round(r.y + Math.min(14, r.height / 2))]; }})()")


async def press(page, element, button='left'):
    x, y = await middle(page, element)
    for kind in ('mousePressed', 'mouseReleased'):
        await page.mouse(kind, x, y, button=button)
    await asyncio.sleep(0.2)


async def edit(page, name, text):
    """A file of this text, open in the Editor, which has the keyboard."""
    await page.ev(f"(async () => {{ await PL.engine.fs('write', {{ path: '/home/user/{name}', data: {json.dumps(text)} }}); await PL.app.openFile('/home/user/{name}'); PL.app.current.editor.focus(); PL.app.current.editor.ta.setSelectionRange(0, 0); return 1; }})()")


# ---- keys -------------------------------------------------------------------------------------------
async def sec_keys():
    page = await fresh()
    try:
        await edit(page, 'k.m', 'here = 1;\nwas = here;\nhere = was + here;\n')       # (here at 0, 16, 22 and 33)
        shut = await window(page, 'open')
        at = "[PL.app.current.editor.ta.selectionStart, PL.app.current.editor.ta.selectionEnd]"
        await key(page, 'f', MOD)
        check(f'keys: {MOD}+F is the Editor\'s own Find', await until(page, "!!document.activeElement.closest('.pl-findbar')", 3), True)
        for letter in 'here':
            await key(page, letter)
        check('keys: ... which has what is typed', await page.ev('document.activeElement.value'), 'here')
        found = []
        for keys in (('g', MOD), ('F3',), ('F3', 'Shift'), ('g', MOD, 'Shift')):
            await key(page, *keys)
            found.append(await page.ev(at))
        check(f'keys: {MOD}+G and F3 go to its next match, with Shift to the one before', [a for a, _ in found], [16, 22, 16, 0]) or print('   ', found)
        check('keys: ... and Firefox\'s own Find stays shut', await window(page, 'open'), shut)
        await key(page, 'Escape')
        await page.ev("PL.app.current.editor.focus(); PL.app.current.editor.ta.setSelectionRange(0, 0); 1")
        await key(page, ' ')
        dirty = await page.ev('PL.app.current.dirty')
        await key(page, 's', MOD)
        check(f'keys: {MOD}+S saves the file', (dirty, await until(page, '!PL.app.current.dirty && "saved"', 5)), (True, 'saved'))
        await key(page, 'F5')
        check('keys: F5 runs the program', bool(await until(page, "PL.app.ws.rows.some((r) => r.name === 'here')", 10)), True)
        check('keys: ... and the page is not loaded anew', await page.ev('window.sameVisit === true'), True)
        await page.ev("PL.app.showDoc(PL.app.docs.find((d) => /k\\.m$/.test(d.key))); PL.app.current.editor.focus(); 1")
        await key(page, 'o', MOD)
        check(f'keys: {MOD}+O is the page\'s Open', bool(await until(page, DIALOG, 3)), True)
        await key(page, 'Escape')
        await until(page, "!document.querySelector('.pl-dialog')", 3)
        await page.ev("PL.app.current.editor.focus(); 1")
        await key(page, 'F1')
        check('keys: F1 opens Help', bool(await until(page, "PL.app.docs.some((d) => d.kind === 'help')", 5)), True) or print('   ', await page.ev('PL.app.docs.map((d) => d.kind).join()'))
        check('keys: and Firefox has opened nothing of its own at any of them', await window(page, 'open'), shut)
    finally:
        await leave(page, 'keys')


# ---- grid -------------------------------------------------------------------------------------------
async def on_cell(page, r, c):
    x, y = await page.ev(f"(() => {{ const g = PL.app.current.vv.grid, b = g.el.getBoundingClientRect(); return [Math.round(b.x + g.headW + g.W * {c} + 20), Math.round(b.y + g.H * ({r} + 1) + g.H / 2)]; }})()")
    await page.click(x, y)
    await asyncio.sleep(0.15)


async def copied(page, before, secs=20):
    """The text on the clipboard as soon as it is another than the one put there before; that one when none comes in time."""
    for _ in range(secs * 10):
        text = await window(page, 'text')
        if text and text != before:
            return text
        await asyncio.sleep(0.1)
    return before


async def pasted(page, r, c, rows, columns):
    """Until cells are pasted there in the Variables view: what was pasted is the selection, once the variable has it."""
    return await until(page, f"(() => {{ const s = PL.app.current.vv.grid.sel(); return [s.r0, s.c0, s.r1, s.c1].join() === '{r},{c},{r + rows},{c + columns}'; }})()", 20)


async def sec_grid():
    page = await fresh()
    try:
        await command(page, 'A = [8 1 6; 3 5 7; 4 9 2];')
        await page.ev("PL.app.openVariable('A').then(() => 1)")
        await until(page, "PL.app.current && PL.app.current.kind === 'var' && PL.app.current.vv.grid && PL.app.current.vv.grid.el.getBoundingClientRect().height > 40", 6)
        shut = await window(page, 'open')
        began = []
        for row, ch in ((1, '/'), (2, "'")):       # (two presses on one cell, as soon as these come, are a double-click)
            await on_cell(page, row, 1)
            await key(page, ch)
            began.append(await page.ev('[PL.app.current.vv.grid.editing, document.activeElement.value]'))
            await key(page, 'Escape')
        check("grid: / and ' typed at a cell begin it, and Firefox's quick find stays shut", (began, await window(page, 'open')), ([[True, '/'], [True, "'"]], shut))
        await on_cell(page, 0, 0)
        await key(page, 'ArrowRight', 'Shift')
        await key(page, 'ArrowDown', 'Shift')
        await window(page, 'put', 'nothing copied yet')
        await key(page, 'c', MOD)
        check(f'grid: {MOD}+C copies the cells chosen', await copied(page, 'nothing copied yet'), '8\t1\n3\t5')
        await window(page, 'put', '20\t30\n40\t50')
        await on_cell(page, 1, 1)
        await key(page, 'v', MOD)
        await pasted(page, 1, 1, 2, 2)
        check(f'grid: {MOD}+V pastes at the chosen one', (await command(page, "clc; fprintf('%g ', A)")).split()[-9:], '8 3 4 1 20 40 6 30 50'.split())
    finally:
        await leave(page, 'grid')


# ---- workspace ---------------------------------------------------------------------------------------
async def sec_workspace():
    page = await fresh()
    try:
        await command(page, "clc; disp('a text to mark'); v = 1;")
        x, y, w = await page.ev("(() => { const t = document.createTreeWalker(PL.app.cmd.out, NodeFilter.SHOW_TEXT); let n; while ((n = t.nextNode()) && !n.data.includes('a text to mark\\n')); const r = document.createRange(); r.selectNodeContents(n); const b = r.getClientRects(); const q = b[b.length - 1]; return [q.x, q.y + q.height / 2, q.width]; })()")
        await page.mouse('mousePressed', x + 2, y)
        await page.mouse('mouseMoved', x + 60, y)
        await page.mouse('mouseReleased', x + 60, y)
        marked = await page.ev('String(getSelection()).length > 2')
        await press(page, "PL.app.ws.table.querySelector('tr[data-name=v]')")
        await window(page, 'put', '1\t2\n3\t4')
        await key(page, 'v', MOD)
        check(f'workspace: {MOD}+V there makes a variable, though a text was marked elsewhere', (marked, await until(page, f"/pasted1/.test({ROWS}) && {ROWS}", 6)), (True, 'pasted1 [1,2;3,4], v 1'))
        check('workspace: ... and nothing is put in at the prompt', await page.ev('PL.app.cmd.ta.value'), '')
    finally:
        await leave(page, 'workspace')


# ---- box --------------------------------------------------------------------------------------------
async def boxed(page):
    """Whether Firefox shows its box, within a few seconds."""
    for _ in range(40):
        if await window(page, 'box'):
            return True
        await asyncio.sleep(0.1)
    return False


async def sec_box():
    page = await fresh()
    try:
        await command(page, 'A = [1 2; 3 4];')
        await window(page, 'put', '5\t6')
        from_menu = ("(() => { const r = PL.app.ws.el.getBoundingClientRect(); PL.app.ws.el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.right - 90, clientY: r.bottom - 60 })); return 1; })()")
        item = "[...document.querySelectorAll('.pl-menu button')].find((b) => b.textContent.startsWith('New variable from the clipboard'))"
        await page.ev(from_menu)
        await press(page, item)
        shown = await boxed(page)
        await window(page, 'paste', True)
        check("box: the Workspace's menu: Firefox's box pressed, a variable is made", (shown, await until(page, f"/pasted1/.test({ROWS}) && {ROWS}", 6)), (True, 'A [1,2;3,4], pasted1 [5,6]'))
        await page.ev(from_menu)
        await press(page, item)
        shown = await boxed(page)
        await window(page, 'paste', False)
        check('box: closed, the page says how else', (shown, bool(await until(page, f"/click in the Workspace and press/.test({TOAST})", 5)), await page.ev(f"/pasted2/.test({ROWS})")), (True, True, False))
        await page.ev("PL.app.openVariable('A').then(() => 1)")
        await until(page, "PL.app.current && PL.app.current.kind === 'var' && PL.app.current.vv.name === 'A' && PL.app.current.vv.grid.el.getBoundingClientRect().height > 40", 6)
        await on_cell(page, 1, 0)
        await press(page, 'PL.app.current.vv.bPaste')
        shown = await boxed(page)
        await window(page, 'paste', True)
        await pasted(page, 1, 0, 1, 2)
        check('box: the Paste button of the Variables view pastes at the chosen cell', (shown, (await command(page, "clc; fprintf('%g ', A)")).split()[-4:]), (True, ['1', '5', '2', '6']))
        await page.ev("PL.app.runCommand(\"t = clipboard('paste');\"); 1")
        shown = await boxed(page)
        await window(page, 'paste', False)
        asks = await until(page, f"/A program asks for the text on the clipboard/.test({DIALOG})", 5)
        await key(page, 'v', MOD)
        check(f'box: a program that asks: closed, the page asks itself, and {MOD}+V answers', (shown, bool(asks), await until(page, f"/t '5/.test({ROWS})", 6)), (True, True, True))
    finally:
        await leave(page, 'box')


# ---- wheel ------------------------------------------------------------------------------------------
async def sec_wheel():
    page = await fresh()
    try:
        await command(page, 'big = zeros(300, 5); figure; plot(0:10, 0:10); xlim([0 10]); drawnow;')
        plot = '[...PL.app.figures.wins.values()][0]'
        zoomed = f"(() => {{ const f = {plot}.renderer.frames.find((x) => x.fr).fr; const b = {plot}.canvas.clientWidth; return +(10 / Math.abs(f.ix(b * 0.7) - f.ix(b * 0.3)) * (0.4 * b)).toFixed(3); }})()"
        async def turn(element, by, mode, times=1):
            x, y = await page.ev(f"(() => {{ const r = {element}.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; }})()")
            for _ in range(times):
                await page.call('Firefox.wheel', {'x': x, 'y': y, 'by': by, 'mode': mode}, session=page.sid)
            await asyncio.sleep(0.3)
        async def rested(what):
            """A place that is scrolled, once it is there (Firefox goes to it in steps)."""
            was = None
            for _ in range(40):
                now = await page.ev(what)
                if now == was:
                    break
                was = now
                await asyncio.sleep(0.25)
            return now
        got = {}
        for name, by, mode, times in (('three lines', -3, 1, 1), ('three times three', -3, 1, 3), ('a page', -1, 2, 1), ('100 pixels', -100, 0, 1)):
            was = await page.ev(zoomed)
            await turn(f'{plot}.canvas', by, mode, times)
            got[name] = round(await page.ev(zoomed) / was, 2)
            await page.ev(f'{plot}.restoreView(); 1')
            await asyncio.sleep(0.3)
        check('wheel: a plot is zoomed by 1.15 a notch, whether it is told in lines, pages or pixels', got, {'three lines': 1.15, 'three times three': 1.52, 'a page': 1.15, '100 pixels': 1.15})
        await command(page, 'close all; clc; for k = 1:200, disp(k), end')
        text = "[...document.querySelectorAll('.pl-cmd, .pl-cmd *')].find((e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY))"
        was = await page.ev(f'{text}.scrollTop')
        await turn(text, -3, 1)
        check('wheel: the Command Window scrolls by three lines', 30 < was - await rested(f'{text}.scrollTop') < 80, True)
        await page.ev("PL.app.openVariable('big').then(() => 1)")
        await until(page, "PL.app.current && PL.app.current.kind === 'var' && PL.app.current.vv.grid.el.getBoundingClientRect().height > 40", 6)
        await turn('PL.app.current.vv.grid.el', 3, 1)
        top = await rested('PL.app.current.vv.grid.top')
        check('wheel: and so do the rows of the Variables view', 2 <= top <= 4, True) or print('   ', top)
    finally:
        await leave(page, 'wheel')


# ---- letters ----------------------------------------------------------------------------------------
async def sec_letters():
    page = await fresh()
    try:
        await edit(page, 'long.m', ''.join(f'x{k} = [{k}, {k}];\n' for k in range(1, 301)))
        await page.ev("PL.app.current.editor.gotoLine(290); 1")
        await asyncio.sleep(0.4)
        # the line with the caret, its number, the bracket marked in it and the place typed at: how high in the window; and the line's height
        where = '''(() => { const ed = PL.app.current.editor, n = ed.cursorLine(), top = (e) => (e ? Math.round(e.getBoundingClientRect().top) : null), frame = ed.el.getBoundingClientRect();
            const line = ed.hl.querySelectorAll('.ln')[n - 1], number = [...ed.gutter.querySelectorAll('.ple-gl')].find((e) => e.textContent.trim() === String(n));
            return { together: [top(line), top(number), Math.round(ed._point(ed.ta.selectionStart).y)], inView: top(line) >= frame.top && top(line) < frame.bottom - 20, lineIs: Math.round(line.getBoundingClientRect().height), n }; })()'''
        got = []
        for by in (1, 1.5, 0.67, 1):
            await window(page, 'zoom', by, True)
            await asyncio.sleep(0.5)
            w = await page.ev(where)
            got.append((w['lineIs'], len(set(w['together'])) == 1 or w['together'], w['inView'], w['n']))
        check('letters: enlarged and made smaller alone, a line, its number and the place typed at stay together, and in view', got,
              [(19, True, True, 290), (29, True, True, 290), (13, True, True, 290), (19, True, True, 290)])
    finally:
        await leave(page, 'letters')


# ---- translated --------------------------------------------------------------------------------------
async def sec_translated():
    page = await fresh()
    try:
        await page.ev("(async () => { await PL.engine.fs('write', { path: '/home/user/wave.m', data: \"%% Section one\\nspeed = 3; % of the wave\\ndisp('it is fast')\\n\" }); await PL.app.openFile('/home/user/wave.m'); await PL.app.refreshFolder?.(); return 1; })()")
        await page.ev("PL.app.runCommand(\"name = 'hello there'; disp('it is done')\"); 1")
        await until(page, f"/it is done/.test({OUTPUT}) && PL.app.ws.rows.length", 8)
        await page.call('Firefox.translate', session=page.sid)
        own = await until(page, "(() => { const all = [...document.querySelectorAll('.pl-details, .pl-group-label')].map((e) => e.textContent).join(' '); return all && all === all.toUpperCase(); })()", 10)
        await asyncio.sleep(0.7)       # (what is not on the page's top is a moment later)
        shown = "PL.app.current.editor.hl.innerText.replace(/\\n+$/, '')"
        check("translated: the page's words are", bool(own), True)
        text = "%% Section one\nspeed = 3; % of the wave\ndisp('it is fast')"
        check('translated: the code in the Editor is not', await page.ev(shown), text)
        await page.ev("PL.app.current.editor.focus(); PL.app.current.editor.ta.setSelectionRange(0, 0); 1")
        for ch in 'ab ':
            await key(page, ch)
        await asyncio.sleep(0.7)
        check('translated: nor is what is typed', await page.ev(shown), f'ab {text}')
        check('translated: nor what the Command Window shows, the workspace and the file on its tab',
              await page.ev(f"[/it is done/.test({OUTPUT}), PL.app.ws.el.querySelector('tbody').innerText.replace(/\\s+/g, ' ').trim(), [...document.querySelectorAll('.pl-edtab .t')].map((e) => e.textContent).filter((t) => /wave/i.test(t))]"),
              [True, "ch name 'hello there' 1×11 char", ['wave.m']])
        await page.ev("PL.app.runCommand('doc linspace'); 1")
        got = "(() => { const h = document.querySelector('.pl-help h2'), s = document.querySelector('.pl-help .pl-doc-summary'), c = document.querySelector('.pl-help pre'); return s && /^[^a-z]+$/.test(s.textContent) && [h.textContent, c.textContent.trim()]; })()"
        check("translated: in the Help the words are, a function's name and the code are not", await until(page, got, 10), ['linspace', 'y = linspace(a, b)'])
    finally:
        await leave(page, 'translated')


# ---- noise ------------------------------------------------------------------------------------------
async def sec_noise():
    page = await fresh(privacy__resistFingerprinting=True)
    try:
        why = 'This browser hands a page noise'
        out = await command(page, "clc; figure('Position', [100 100 400 300]); image(uint8(cat(3, [10 20], [30 40], [50 60]))); axis off; saveas(gcf, 'p.png')")
        check('noise: a picture of the figure is refused, and the reason said', (why in out, 'Error using saveas' in out), (True, True))
        out = await command(page, "clc; saveas(gcf, 'p.svg'); e = extractBetween(fileread('p.svg'), 'base64,', '\"'); f = fopen('q.png', 'w'); fwrite(f, matlab.net.base64decode(e{1})); fclose(f); fprintf('%d ', imread('q.png'))")
        check('noise: its SVG file has the image as it was given', out.split()[-6:], '10 20 30 40 50 60'.split())
        ask = [one for one in await window(page, 'asked') if 'canvas' in one]
        check('noise: Firefox has its question about the site ready', len(ask), 1) or print('   ', ask)
        await window(page, 'answer', ask[0], True)
        await asyncio.sleep(0.4)
        out = await command(page, "clc; saveas(gcf, 'p.png'); a = imread('p.png'); F = getframe(gcf); m = squeeze(a(round(end / 2), round(end * 0.3), :)); fprintf('%d ', m, F.cdata(150, 120, :))")
        check('noise: allowed, the picture and getframe are the figure', out.split()[-6:], '10 30 50 10 30 50'.split())
    finally:
        await leave(page, 'noise')


# ---- keep -------------------------------------------------------------------------------------------
async def sec_keep():
    page = await fresh()
    try:
        await edit(page, 'one.m', 'a = 1;\n')
        await command(page, 'b = 2;')
        before = await window(page, 'asked')
        await page.ev("PL.app.current.editor.focus(); 1")
        await key(page, ' ')
        await key(page, 's', MOD)
        await until(page, '!PL.app.current.dirty', 5)
        for _ in range(30):
            if 'persistent-storage' in await window(page, 'asked'):
                break
            await asyncio.sleep(0.1)
        check('keep: at the first save, and not before, Firefox asks whether the site may keep its files', (before, await window(page, 'asked')), ([], ['persistent-storage']))
        await window(page, 'answer', 'persistent-storage', True)
        check('keep: allowed, they are kept', bool(await until(page, 'navigator.storage.persisted()', 5)), True)
        await page.ev("PL.app.engineInfo(); 1")
        check('keep: and the engine\'s box says so', bool(await until(page, f"/keeps them until this site’s data is cleared/.test({DIALOG})", 5)), True)
        await key(page, 'Escape')
        await page.ev("PL.app.current.editor.focus(); 1")
        await key(page, ' ')
        await key(page, 's', MOD)
        await until(page, '!PL.app.current.dirty', 5)
        await asyncio.sleep(0.4)
        check('keep: the next save asks nothing', await window(page, 'asked'), [])
    finally:
        await leave(page, 'keep')


# ---- print ------------------------------------------------------------------------------------------
async def sec_print():
    page = await fresh(print_printer='Mozilla Save to PDF')      # (the file "printer", whatever the computer has)
    try:
        await edit(page, 'p.m', '%% A report\n% With some words.\nplot(1:5)\n%% More\n' + 'x = 1;\n' * 196)
        await key(page, 'p', MOD)
        said = await window(page, 'printed')
        check(f'print: {MOD}+P in a program: Firefox\'s print window has all of it', (bool(said) and 4 <= said['sheets'] <= 6, bool(said) and said['title'].startswith('PyLAB')), (True, True)) or print('   ', said)
        await command(page, "figure; plot(1:5); title('Five')")
        await press(page, "document.querySelector('.pl-figwin.is-current .pl-figtitle .t')")
        await key(page, 'p', MOD)
        said = await window(page, 'printed')
        check('print: ... in a figure: the figure, on a sheet of its own', said, {'sheets': 1, 'title': 'Figure'})
        await command(page, "close all; publish('/home/user/p.m')")
        await until(page, "!!document.querySelector('iframe.pl-report')?.contentDocument?.querySelector('h1') && !PL.engine.busy", 60)
        await press(page, "[...document.querySelectorAll('.pl-edtab .t')].find((e) => e.textContent === 'p.html')")
        await key(page, 'p', MOD)
        said = await window(page, 'printed')
        check('print: ... in a published page: the page', (bool(said) and said['sheets'] >= 2, bool(said) and said['title']), (True, 'A report')) or print('   ', said)
        await press(page, "document.querySelector('iframe.pl-report')")
        await key(page, 'p', MOD)
        check('print: ... also after a press in it', await window(page, 'printed'), said)
        check('print: ... and the page goes on after it', (await command(page, "clc; disp('here')")).rstrip('> \n').endswith('here'), True)
    finally:
        await leave(page, 'print')


SECTIONS = {'keys': sec_keys, 'grid': sec_grid, 'workspace': sec_workspace, 'box': sec_box, 'wheel': sec_wheel, 'letters': sec_letters, 'translated': sec_translated, 'noise': sec_noise, 'print': sec_print, 'keep': sec_keep}


if __name__ == '__main__':
    with urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version') as r:
        if json.load(r).get('Browser') != 'Firefox':
            sys.exit(f'port {CDP} is another browser\'s: this suite asks Firefox\'s own window (firefox.py)')
    sys.exit(asyncio.run(run_parts(SECTIONS, check)))

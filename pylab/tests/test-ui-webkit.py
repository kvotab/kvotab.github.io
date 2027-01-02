#!/usr/bin/env python3
"""pylab.html in Safari's engine: what Safari lets a page do only at a press.

Safari lets a page read the clipboard, open another page and open a box for
files only during a press of the mouse or a key, and write to the clipboard
or start a sound only within about five seconds of one. A program asks for
these whenever it gets to them. The other suites run in Safari's engine too
(webkit.py), but a script that a test runs in the page counts as a press
there. So each thing here is asked for by real keys and presses alone, long
after the last script:

- copy: clipboard('copy', ...) some seconds into a program: the page asks,
  and has it copied when its button is pressed. The whole of the Command
  Window copied by ⌘C, without the prompt that waits.
- paste: clipboard('paste'), answered by the button, by ⌘V, by Enter and
  by Escape.
- web: a page that a program opens: its address in the Command Window,
  which opens it when it is pressed.
- sound: a sound some seconds into a program is told of and heard at the
  next key, the last one if there were several.
- workspace: ⌘V in the Workspace, and its menu's item, make a variable;
  the Edit menu has its Paste there.
- grid: cells of the Variables view copied by ⌘C, pasted by ⌘V and by the
  Paste button.
- figure: Copy to Clipboard in a figure's save menu.
- boxes: the five places that open a box for files open it.

And what this engine does to SciPy (pylab/py/plab/webkit.py):

- distributions: the first 60,000 values of betainc, tcdf, tinv, fcdf, finv,
  betainv, binocdf and binoinv in a page, and in each worker of a parallel
  pool: none is NaN.

Start a server on the repository root and Safari's engine,

    python3 resources/tests/serve.py 8811 &
    python3 pylab/tests/webkit.py 9311 &

on PYLAB_HTTP_PORT and PYLAB_CDP_PORT (defaults 8811 and 9311), then

    python3 pylab/tests/test-ui-webkit.py --jobs 4   # about a minute
    python3 pylab/tests/test-ui-webkit.py paste web  # the ones named

Exit status 0 when every check passes.
"""
import asyncio
import json
import sys
import urllib.request

from cdp import BASE, CDP, Checks, open_page, run_parts, until, wait_engine

check = Checks()
board = None    # the clipboard: a Board
SHIFT, CMD = 8, 4
OVER = 6        # seconds after which a press counts no more, and a little
# The Command Window writes in the next animation frame: write what is pending.
OUTPUT = '(() => { const c = PL.app.cmd; if (c.pendingRuns && c.pendingRuns.length) { cancelAnimationFrame(c._raf); c._flush(); } return c.out.textContent; })()'
DIALOG = "document.querySelector('.pl-dialog')?.textContent || ''"


class Board:
    """The clipboard, which all pages here share (it is webkit.py's own, not the computer's): held by one section at a
    time, from what is put on it to what is read of it. Both are done in a page of their own, as they count as presses."""
    def __init__(self):
        self.lock, self.page = asyncio.Lock(), None

    async def open(self):
        self.page = await open_page(f'{BASE}/robots.txt', own=True)
        await until(self.page, "location.pathname === '/robots.txt'")

    async def __aenter__(self):
        await self.lock.acquire()
        try:
            await self.put('as before')
        except BaseException:
            self.lock.release()
            raise
        return self

    async def __aexit__(self, *_):
        self.lock.release()

    async def put(self, text):
        await self.page.ev(f'navigator.clipboard.writeText({json.dumps(text)}).then(() => 1)')

    async def text(self):
        return await self.page.ev("navigator.clipboard.readText().catch((e) => 'refused: ' + e.message)")

    async def kinds(self):
        return await self.page.ev("navigator.clipboard.read().then((l) => l.map((i) => i.types).flat()).catch((e) => 'refused: ' + e.message)")


async def fresh():
    """A page with its engine started."""
    page = await open_page(f'{BASE}/pylab.html', own=True)
    page.opened, page.chosen = [], 0

    async def opened(p):
        page.opened.append(p['url'])

    async def chooser(p):
        page.chosen += 1
    page.handlers.update({'Page.windowOpen': opened, 'Page.fileChooserOpened': chooser})
    await page.call('Page.setInterceptFileChooserDialog', {'enabled': True}, session=page.sid)
    if await wait_engine(page) != 'ready':
        await page.close()
        raise RuntimeError('the engine did not start')
    return page


async def leave(page, name):
    check(f'{name}: no script errors', page.errors, [])
    await page.close()


async def command(page, code):
    await page.ev(f'PL.app.runCommand({json.dumps(code)}).then(() => 1)', timeout=180)
    await until(page, '!PL.engine.busy')
    await asyncio.sleep(0.2)
    return await page.ev(OUTPUT)


async def cmd_key(page, letter, menu):
    """⌘ and a letter, with what the Edit menu does at it."""
    key = {'key': letter, 'code': f'Key{letter.upper()}', 'modifiers': CMD}
    await page.call('Input.dispatchKeyEvent', {'type': 'keyDown', **key, 'commands': [menu]}, session=page.sid)
    await page.call('Input.dispatchKeyEvent', {'type': 'keyUp', **key}, session=page.sid)


async def typed(page, line, wait, before=OVER):
    """A line typed in the Command Window by its keys, and Enter pressed when nothing counts as a press any more."""
    await page.ev('PL.app.cmd.ta.focus(); 1')
    for ch in line:
        await page.key(ch, text=ch, modifiers=SHIFT if ch in '~!@#$%^&*()_+{}|:"<>?' or ch.isupper() else 0)
    await asyncio.sleep(before)
    await page.key('Enter')
    await asyncio.sleep(wait)


async def place(page, selector, text):
    """The middle of what is there with that text."""
    return await until(page, f"(() => {{ const b = [...document.querySelectorAll({json.dumps(selector)})].find((x) => x.textContent.trim().startsWith({json.dumps(text)}) && x.getClientRects().length); "
                             "if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")


async def press(page, at, button='left'):
    await page.mouse('mouseMoved', *at)
    await page.mouse('mousePressed', *at, button=button)
    await page.mouse('mouseReleased', *at, button=button)


async def from_menu(page, panel, item):
    """A right-click on a panel's empty part (above a scroll bar, if there is one), and where the item of its menu is."""
    await press(page, await page.ev(f"(() => {{ const r = {panel}.getBoundingClientRect(); return [r.left + r.width / 2, r.bottom - 30]; }})()"), button='right')
    return await place(page, '.pl-menu [role^=menuitem]', item)


async def sec_copy():
    page = await fresh()
    try:
        await typed(page, f"pause({OVER + 0.5}); clipboard('copy', 'late'); disp('went on')", OVER + 3)
        asked = 'Copy to the clipboard' in await page.ev(DIALOG)
        at = await place(page, '.pl-dialog button', 'Copy')
        await asyncio.sleep(OVER)
        async with board:
            await press(page, at)
            out = await until(page, f"/went on\\n/.test({OUTPUT}) && {OUTPUT}") or ''
            check("copy: a program that copies a while after the last press: the page asks, and copies at the press of its button",
                  (asked, await board.text(), 'rror' in out), (True, 'late', False)) or print('   ', repr(out[-300:]))
        # the whole of the Command Window marked and copied: what was typed and printed, without the prompt that waits at its end
        await command(page, "disp('printed')")
        async with board:
            await page.ev('getSelection().selectAllChildren(PL.app.cmd.el); 1')
            await cmd_key(page, 'c', 'copy')
            await asyncio.sleep(0.5)
            text = await board.text()
            check('copy: the prompt that waits is not in what is copied of the Command Window', (">> disp('printed')\nprinted" in text, text.rstrip().endswith('printed')), (True, True)) or print('   ', repr(text[-300:]))
    finally:
        await leave(page, 'copy')


async def sec_paste():
    page = await fresh()
    try:
        for how, want in (('the button', "'from the clipboard'"), ('⌘V', "'from the clipboard'"), ('Enter', "'from the clipboard'"), ('Escape', 'Cancel was pressed.')):
            await page.ev('PL.app.cmd.clear(); 1')
            await typed(page, "t = clipboard('paste')", 1.5, before=0)
            asked = 'Paste from the clipboard' in await page.ev(DIALOG)
            at = await place(page, '.pl-dialog button', 'Paste')
            await asyncio.sleep(OVER)
            async with board:
                await board.put('from the clipboard')
                await (press(page, at) if how == 'the button' else cmd_key(page, 'v', 'paste') if how == '⌘V' else page.key(how))
                out = await until(page, f"!PL.engine.busy && !document.querySelector('.pl-dialog') && {OUTPUT}") or ''
            check(f'paste: a program that asks for the clipboard has it by {how}' if how != 'Escape' else 'paste: and an error when Escape gives it up', (asked, want in out), (True, True)) or print('   ', repr(out[-300:]))
    finally:
        await leave(page, 'paste')


async def sec_web():
    page = await fresh()
    try:
        url = 'https://example.com/a?b=1&c=2'
        await typed(page, f"web('{url}')", 1.5)
        first = list(page.opened)
        at = await place(page, '.pl-cmd-out a', url)
        await asyncio.sleep(OVER)
        await press(page, at)
        await asyncio.sleep(0.5)
        check('web: a page a program opens: Safari holds it back; its address in the Command Window opens it at the press', (first, page.opened), ([], [url]))
    finally:
        await leave(page, 'web')


async def sec_sound():
    page = await fresh()
    try:
        said = "[...document.querySelectorAll('.pl-toast')].map((t) => t.textContent).join(' ')"
        await typed(page, f'pause({OVER + 0.5}); sound(sin(1:200), 8000); sound(sin(1:300), 8000)', OVER + 2.5)
        # (the first question counts as a press for what the page begins from then on, but no event tells the page of it)
        told, heard = await page.ev(f"[{said}, PL.app.lastSound || null]")
        await asyncio.sleep(OVER)
        await page.key('Shift')
        await asyncio.sleep(1)
        check('sound: a while after the last press Safari holds it back: the page says so, and the last one is heard at the next key',
              ('holds back a sound' in told, heard, await page.ev('PL.app.lastSound && PL.app.lastSound.samples'), await page.ev(said)), (True, None, 300, ''))
    finally:
        await leave(page, 'sound')


async def sec_workspace():
    page = await fresh()
    try:
        names = "PL.app.ws.rows.map((r) => `${r.name} ${r.size}`).join(', ')"
        at = await page.ev("(() => { const r = PL.app.ws.el.getBoundingClientRect(); return [r.left + r.width / 2, r.bottom - 10]; })()")
        await asyncio.sleep(OVER)
        async with board:
            await board.put('1\t2\n3\t4\n')
            await press(page, at)
            await cmd_key(page, 'v', 'paste')
            await asyncio.sleep(1)
        check('workspace: ⌘V there makes a variable of the cells on the clipboard', await until(page, names), 'pasted1 2×2')
        # (Safari asks the page by this event whether its menu's Paste is to be had: in what is not a field, only when it is taken)
        check('workspace: Paste in the Edit menu is there too', await page.ev("(() => { const e = new Event('beforepaste', { bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(e); return [PL.app.ws.el.contains(document.activeElement), e.defaultPrevented]; })()"), [True, True])
        at = await from_menu(page, 'PL.app.ws.el', 'New variable from the clipboard')
        await asyncio.sleep(OVER)
        async with board:
            await board.put('1\t2\t3\n4\t5\t6\n')
            await press(page, at)
            await asyncio.sleep(1)
        check("workspace: and its menu's item", await until(page, f"/,/.test({names}) && {names}"), 'pasted1 2×2, pasted2 2×3')
    finally:
        await leave(page, 'workspace')


async def sec_grid():
    page = await fresh()
    try:
        await command(page, 'A = magic(3);')
        await page.ev("PL.app.openVariable('A'); 1")
        await until(page, "!!document.querySelector('.pl-varbody textarea')")
        await asyncio.sleep(0.5)
        cell = await page.ev("(() => { const r = document.querySelector('.pl-varbody').getBoundingClientRect(); return [r.left + 70, r.top + 32]; })()")
        await asyncio.sleep(OVER)
        async with board:
            await press(page, cell)
            await cmd_key(page, 'a', 'selectAll')
            await cmd_key(page, 'c', 'copy')
            await asyncio.sleep(1)
            check('grid: ⌘C copies the cells chosen', await board.text(), '8\t1\t6\n3\t5\t7\n4\t9\t2')
            await board.put('10\t20')
            await press(page, cell)
            await cmd_key(page, 'v', 'paste')
            await asyncio.sleep(1)
        keys = ' 10 ' in await command(page, "fprintf(' %g ', A)")
        at = await place(page, '.pl-varbar button', 'Paste')
        await asyncio.sleep(OVER)
        async with board:
            await board.put('30\t40')
            await press(page, at)
            await asyncio.sleep(1)
        check('grid: ⌘V and the Paste button paste at the chosen cell', (keys, ' 30 ' in await command(page, "fprintf(' %g ', A)")), (True, True))
    finally:
        await leave(page, 'grid')


async def sec_figure():
    page = await fresh()
    try:
        await command(page, 'plot(1:10); drawnow')
        await press(page, await page.ev("(() => { const r = [...PL.app.figures.wins.values()].pop().btnSave.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()"))
        at = await place(page, '.pl-menu [role^=menuitem]', 'Copy to Clipboard')
        await asyncio.sleep(OVER)
        async with board:
            await press(page, at)
            await until(page, "/on the clipboard/.test(document.querySelector('.pl-toast')?.textContent)")
            check('figure: Copy to Clipboard in its save menu', await board.kinds(), ['image/png'])
    finally:
        await leave(page, 'figure')


async def sec_boxes():
    page = await fresh()
    try:
        for panel, item in ((None, 'Upload Files…'), (None, 'Import Data…'), ('PL.app.folder.el', 'Upload files…'), ('PL.app.folder.el', 'Upload a folder…'), ('PL.app.ws.el', 'Import data…')):
            at = await from_menu(page, panel, item) if panel else await place(page, '.pl-strip button', item)
            before = page.chosen
            await asyncio.sleep(OVER)
            await press(page, at)
            await asyncio.sleep(0.6)
            check(f'boxes: {item} {"in a menu " if panel else ""}opens the box for files', page.chosen - before, 1)
            await page.call('DOM.setFileInputFiles', {'files': [], 'backendNodeId': -1}, session=page.sid)     # (given up)
    finally:
        await leave(page, 'boxes')


async def sec_distributions():
    """SciPy's distributions, which this engine compiles wrongly when they begin to be used much (webkit.py)."""
    calls = ('betainc(u, 2, 9)', 'tcdf(-9*u, 7.5)', 'tinv(u, 12)', 'fcdf(9*u, 3, 40)', 'finv(u, 3, 40)', 'betainv(u, 2, 5)', 'binocdf(round(40*u), 40, 0.3)', 'binoinv(u, 40, 0.3)')
    bad = ' '.join(f'nnz(~isfinite({c}))' for c in calls)
    page = await fresh()
    try:
        out = await command(page, f"u = linspace(0.001, 0.999, 60000); fprintf('<%s>\\n', num2str([{bad}]))")
        check('distributions: of the first 60,000 values of each in a page none is missing', out.split('<')[-1].split('>')[0].split(), ['0'] * len(calls))
        out = await command(page, f"far = max(abs(tcdf(-9*u, 7.5) - betainc(7.5./(7.5 + 81*u.^2), 3.75, 0.5)/2)); fprintf('<%d>\\n', far < 1e-12)")
        check('distributions: tcdf is what betainc makes of it', out.split('<')[-1].split('>')[0], '1')
        out = await command(page, "parpool(2); n = zeros(1, 4); parfor i = 1:4, n(i) = nnz(~isfinite(tcdf(-9*linspace(0.001, 0.999, 60000), 7.5))); end, fprintf('<%s>\\n', num2str(n)); delete(gcp);")
        check('distributions: nor in the workers of a parallel pool', out.split('<')[-1].split('>')[0].split(), ['0'] * 4)
    finally:
        await leave(page, 'distributions')


SECTIONS = {'copy': sec_copy, 'paste': sec_paste, 'web': sec_web, 'sound': sec_sound, 'workspace': sec_workspace, 'grid': sec_grid, 'figure': sec_figure, 'boxes': sec_boxes, 'distributions': sec_distributions}


if __name__ == '__main__':
    with urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version') as r:
        if json.load(r)['Browser'] != 'WebKit':
            sys.exit(f"At port {CDP} is another browser: this suite is for Safari's engine (webkit.py).")
    board = Board()

    async def main():
        await board.open()
        try:
            return await run_parts(SECTIONS, check)
        finally:
            await board.page.close()
    sys.exit(asyncio.run(main()))

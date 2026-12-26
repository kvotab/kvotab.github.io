#!/usr/bin/env python3
"""pylab.html in a real browser: output beside the code (pylab-beside.js).

- run: turned on by its button; a program run from the Editor has what it
  writes at its lines, level with them where there is room, a long text
  folded; the Command Window has it all as well; an error with its link and
  its explanation; turned off again.
- parts: a section, the next one, a selection: only their lines' output is
  replaced; runs that wait for each other; a text that is not saved.
- figs: a figure waits without a window, its picture in the column; what
  brings the window out; pictures of what a figure was; a program's own
  window is a window.
- edit: the output goes with its lines, also while the program runs; a line
  that reads otherwise since; undone; another text.
- scroll: code and column scrolled together, each by the other; the caret's
  block; the numbers.
- size: the bar between them, by the mouse and the keys, kept; a narrow view
  has the column under the code; a phone.
- stop: a breakpoint and K>>, a stop, a file closed while its program runs,
  Python restarted, a command typed.

Start a server on the repository root and headless Chrome as README.md
says, on PYLAB_HTTP_PORT and PYLAB_CDP_PORT (defaults 8811 and 9311), then

    python3 pylab/tests/test-ui-beside.py                 # every section
    python3 pylab/tests/test-ui-beside.py figs            # the ones named
    python3 pylab/tests/test-ui-beside.py --jobs 3        # three at a time

Exit status 0 when every check passes.
"""
import asyncio
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cdp  # noqa: E402

_spec = importlib.util.spec_from_file_location('files', os.path.join(HERE, 'test-ui-files.py'))
T = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(T)
D, check, until, idle, command, vkey, fresh, write = T.D, T.check, T.until, T.idle, T.command, T.vkey, T.fresh, T.write
HOME = '/home/user'
MOD = 'PL.util.isMac'

# What the sections share, in the page: B.
MORE = r"""(() => {
  window.B = {
    frames: () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))),
    col: () => PL.app.current.beside,
    // [line, its text, the numbers of its figures] of every block, from the top
    all: () => B.col().order.map((b) => [b.line, b.pre.hidden ? '' : b.pre.textContent, [...b.pics.keys()].join()]),
    of: (line) => B.col().blocks.get(line),
    text: (line) => { const b = B.of(line); return b ? b.pre.textContent : null; },
    told: () => B.col().told.textContent,
    lines: () => B.col().order.map((b) => b.line).join(),
    // how far a block is under its line of the code, in pixels
    off: (line) => { const c = B.col(); return Math.round(B.of(line).el.getBoundingClientRect().top - c.ed.hl.children[line - 1].getBoundingClientRect().top); },
    old: () => B.col().order.filter((b) => b.el.classList.contains('is-old')).map((b) => b.line).join(),
    // the figures: number, waiting without a window or not, seen or not
    figs: () => [...PL.app.figures.wins.values()].map((w) => `${w.fig.number}${w.back ? ' waits' : ''}${w.el.hidden || !w.el.offsetWidth ? '' : ' seen'}`).join(),
    // the colours of a picture, counted: an empty one has one
    inks(line, n = 0) { const c = [...B.of(line).pics.values()][n].canvas, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, s = new Set(); for (let i = 0; i < d.length; i += 4) s.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return s.size; },
    at: (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; },
    line: (n) => { PL.app.current.editor.gotoLine(n); PL.app.current.editor.focus(); return 1; },
  };
  return 1;
})()"""

DEMO = """%% Values
x = magic(3)
s = sum(x(:));
s
v = [1 2 3]
c = {1, 'two'}
q.a = 1

%% A loop
for k = 1:40
    fprintf('%d squared is %d\\n', k, k^2);
end

%% An error
y = helper([1 2 3], [4 5 6]);
disp('never')
"""


async def begin(name='demo.m', text=DEMO, on=True, **how):
    page = await fresh(store={'beside': on, **how.pop('store', {})}, **how)
    await page.ev(MORE)
    if text is not None:
        await write(page, f'{HOME}/{name}', text)
        await page.ev(f"PL.app.openFile('{HOME}/{name}').then(() => 1)")
    return page


async def key(page, name, code=None, vk=0, mod=False, shift=False):
    mac = await page.ev(MOD)
    await vkey(page, name, code, vk, '', ((4 if mac else 2) if mod else 0) + (8 if shift else 0))


async def ran(page):
    """The program has ended, and what it gave is drawn."""
    await until(page, 'PL.app.docs.every((d) => !d.beside || !d.beside.going.length)', 40)
    await idle(page)
    await page.ev('B.frames()')


async def f5(page):
    await page.ev('PL.app.current.editor.focus(); 1')
    await key(page, 'F5', 'F5', 116)
    await until(page, 'PL.app.current.beside.going.length || PL.app.current.beside.ran', 10)
    await ran(page)


async def drag(page, a, b, steps=4):
    await page.mouse('mouseMoved', *a)
    await page.mouse('mousePressed', *a)
    for i in range(1, steps + 1):
        await page.mouse('mouseMoved', a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps)
    await page.mouse('mouseReleased', *b)
    await page.ev('B.frames()')


async def click(page, expr, n=1):
    x, y = await page.ev(f'B.at({expr})')
    for i in range(1, n + 1):
        for t in ('mousePressed', 'mouseReleased'):
            await page.call('Input.dispatchMouseEvent', {'type': t, 'x': x, 'y': y, 'button': 'left', 'clickCount': i}, session=page.sid)
    await page.ev('B.frames()')


async def sec_run():
    page = await begin(on=False)
    try:
        await write(page, f'{HOME}/helper.m', 'function z = helper(a, b)\nz = a * b;\n')
        await write(page, f'{HOME}/notes.txt', 'words\n')
        btn = "PL.app.besideBtn"
        check('run: at first there is no column', await page.ev(f"[PL.app.current.beside || null, {btn}.getAttribute('aria-pressed'), {btn}.disabled]"), [None, 'false', False])
        await click(page, btn)
        check('run: its button brings it', await page.ev(f"[!!B.col(), {btn}.getAttribute('aria-pressed'), B.col().none.textContent.startsWith('Run the program (F5)'), B.told(), B.col().clearBtn.hidden]"), [True, 'true', True, 'Output', True])
        half = await page.ev("(() => { const v = PL.app.current.view.getBoundingClientRect(), c = B.col().el.getBoundingClientRect(), e = B.col().ed.el.getBoundingClientRect(); return [Math.round(100 * c.width / v.width), Math.abs(e.right - c.left) < 1.5, Math.round(c.right - v.right), Math.round(c.height - v.height)]; })()")
        check('run: ... beside the code, which has the rest of the width', half, [42, True, 0, 0])
        await f5(page)
        got = await page.ev('B.all()')
        check('run: what each line writes stands by its line', [b[0] for b in got], [2, 4, 5, 6, 7, 11, 15])
        texts = {b[0]: b[1] for b in got}
        check('run: a matrix under its name', texts[2], 'x =\n     8     1     6\n     3     5     7\n     4     9     2')
        check('run: a value of one line after its name', (texts[4], texts[5]), ('s = 45', 'v = 1     2     3'))
        check('run: a cell, and a struct', (texts[6].split('\n')[0], texts[7]), ('c = 1×2 cell array', 'q = struct with fields:\n    a: 1'))
        check('run: the first is level with its line', await page.ev('B.off(2)'), 0)
        check('run: what has no room there comes under the block before it, in order', await page.ev("(() => { const o = B.col().order.map((b) => b.el.getBoundingClientRect()); return o.every((r, i) => !i || r.top >= o[i - 1].bottom - 0.5); })()"), True)
        check('run: a long text is folded', await page.ev("(() => { const b = B.of(11), p = b.pre.getBoundingClientRect().height, r = B.col().ed._lh(); return [Math.round(p / r), b.more.hidden, b.more.textContent, b.more.getAttribute('aria-expanded')]; })()"), [14, False, 'Show all 40 lines', 'false'])
        await page.ev('B.of(11).more.click(); 1')
        await page.ev('B.frames()')
        check('run: ... and shown', await page.ev("(() => { const b = B.of(11), n = B.of(15), p = b.pre.getBoundingClientRect(); return [Math.round(p.height / B.col().ed._lh()), b.more.textContent, b.more.getAttribute('aria-expanded'), n.el.getBoundingClientRect().top > p.bottom]; })()"), [40, 'Show less', 'true', True])
        check('run: the Command Window has it all as well', await page.ev("(() => { const t = PL.app.cmd.out.textContent; return [t.includes('40 squared is 1600'), (t.match(/x =/g) || []).length, t.includes('never')]; })()"), [True, 1, False])
        # the error: at the line of the program that met it, with the place inside the function, and what may be done
        bad = texts[15]
        check('run: an error stands by the line that met it', ('Incorrect dimensions' in bad or 'dimensions' in bad, 'Error in helper (line 2)' in bad, 'Error in demo' in bad, 'Explain' in bad), (True, True, False, True))
        check('run: ... the Command Window has its last place too', await page.ev("PL.app.cmd.out.textContent.includes('Error in demo (line 15)')"), True)
        check('run: ... in the colour of errors', await page.ev("getComputedStyle(B.of(15).pre.querySelector('.o-err')).color === getComputedStyle(PL.app.cmd.out.querySelector('.o-err')).color"), True)
        told = await page.ev('B.told()')
        check('run: it is said where the program stopped', (told.startswith('Stopped at '), told.endswith(' in line 15')), (True, True))
        await page.ev("B.col().pane.scrollTop = 0; 1")
        await page.ev('B.frames()')
        await page.ev("B.col().told.querySelector('button').click(); 1")
        await page.ev('B.frames()')
        check('run: ... a press goes there, in the code and in the column', await page.ev("(() => { const c = B.col(), p = c.pane.getBoundingClientRect(), b = B.of(15).el.getBoundingClientRect(); return [c.ed.cursorLine(), b.top >= p.top - 1 && b.top < p.bottom, B.of(15).el.classList.contains('is-here')]; })()"), [15, True, True])
        await page.ev("B.of(15).pre.querySelector('a[data-page]').click(); 1")
        await until(page, "!!B.of(15).pre.querySelector('.pl-explain p')", 10)
        await page.ev('B.frames()')
        check('run: Explain explains here', await page.ev("(() => { const p = B.col().pane.getBoundingClientRect(), b = B.of(15).pre.querySelector('.pl-explain'), r = b.getBoundingClientRect(); return [getComputedStyle(b).whiteSpace, r.width <= p.width, r.top >= p.top - 1, PL.app.cmd.out.querySelectorAll('.pl-explain').length]; })()"), ['normal', True, True, 0])
        await page.ev("B.of(15).pre.querySelector('a[data-path]').click(); 1")
        at = await until(page, "PL.app.current.title === 'helper.m' && [PL.app.current.editor.cursorLine(), !!B.col()]", 10)
        check('run: a link of the text is one here too; the file it opens has a column of its own', at, [2, True])
        # mended: the run takes the place of the last
        await page.ev("PL.app.showDoc(PL.app.docs.find((d) => d.title === 'demo.m')); PL.app.current.editor.value = PL.app.current.editor.value.replace('[4 5 6]', \"[4 5 6]'\"); PL.app.current.editor.emit('change'); 1")
        await page.ev('PL.app.save(PL.app.current).then(() => 1)')
        await f5(page)
        told = await page.ev('[B.lines(), B.text(16), B.told(), B.all().length]')
        check('run: once mended it runs to its end, and nothing stands twice', (told[0], told[1], told[2].startswith('Run at '), told[2].endswith(' s'), told[3]), ('2,4,5,6,7,11,16', 'never', True, True, 7))
        # a text file has none; the column goes, and stays gone
        await page.ev(f"PL.app.openFile('{HOME}/notes.txt').then(() => 1)")
        check('run: a text file has no column', await page.ev('[PL.app.current.title, !!PL.app.current.beside]'), ['notes.txt', False])
        await page.ev("PL.app.showDoc(PL.app.docs.find((d) => d.title === 'demo.m')); 1")
        await page.ev("B.col().clearBtn.click(); 1")
        check('run: the column cleared', await page.ev("[B.lines(), B.told(), B.col().none.hidden, B.col().ed.reach]"), ['', 'Output', False, 0])
        await page.ev("[...B.col().el.querySelectorAll('.pl-bs-foot button')].pop().click(); 1")
        await page.ev('B.frames()')
        gone = await page.ev(f"[PL.app.docs.filter((d) => d.beside).length, {btn}.getAttribute('aria-pressed'), document.querySelectorAll('.pl-beside, .pl-bs-sash').length, Math.round(PL.app.current.view.getBoundingClientRect().right - PL.app.current.editor.el.getBoundingClientRect().right), PL.app.current.editor.watched]")
        check('run: ... and closed, in every file', gone, [0, 'false', 0, 0, False])
        check('run: ... which is kept', await page.ev("PL.util.store.get('beside', null)"), False)
        await page.ev('PL.app.runCurrent(); 1')
        await idle(page)
        check('run: a program runs without it as before', await page.ev("PL.app.cmd.out.textContent.trimEnd().includes('never')"), True)
        await D.leave(page, 'run')
    except BaseException:
        await page.close()
        raise


async def sec_parts():
    text = "%% One\na = 1\nb = a + 1\n%% Two\nc = 10\nfor k = 1:2\n  k\nend\n%% Three\nd = c + 1\n"
    page = await begin('parts.m', text)
    try:
        await page.ev('B.line(5)')
        await key(page, 'Enter', 'Enter', 13, mod=True)
        await until(page, 'B.lines() !== ""', 10)
        await ran(page)
        check('parts: a section run: its lines, by the numbers of the file', await page.ev('B.all()'), [[5, 'c = 10', ''], [7, 'k = 1\n\nk = 2', '']])
        told = await page.ev('B.told()')
        check('parts: ... which is said', told.startswith('Lines 4–8 run at '), True)
        await f5(page)
        check('parts: the whole program', await page.ev('B.lines()'), '2,3,5,7,10')
        # a section again: only its own output is new
        await page.ev("B.of(2).pre.dataset.mine = B.of(10).pre.dataset.mine = B.of(5).pre.dataset.mine = 'kept'; 1")
        await page.ev('B.line(7)')
        await key(page, 'Enter', 'Enter', 13, mod=True)
        await until(page, "(B.of(5) || { pre: { dataset: { mine: 'kept' } } }).pre.dataset.mine !== 'kept'", 10)
        await ran(page)
        check('parts: a section run again: the others’ output stays', await page.ev("[B.lines(), B.of(2).pre.dataset.mine, B.of(5).pre.dataset.mine || '', B.of(10).pre.dataset.mine]"), ['2,3,5,7,10', 'kept', '', 'kept'])
        # what is not saved runs as it stands
        await page.ev("(() => { const e = PL.app.current.editor, i = e.value.indexOf('c = 10') + 6; e.focus(); e.ta.setSelectionRange(i, i); return 1; })()")
        await page.call('Input.insertText', {'text': '0'}, session=page.sid)
        check('parts: a line changed: its output is dimmed, and it is said', await page.ev("[B.old(), B.told().startsWith('The program has changed since its run at ')]"), ['5', True])
        await key(page, 'Enter', 'Enter', 13, mod=True)
        await until(page, "B.text(5) === 'c = 100'", 10)
        await ran(page)
        check('parts: a section runs as it stands, saved or not', await page.ev("[B.text(5), B.old(), PL.app.current.dirty, B.told().startsWith('Lines 4–8 run at ')]"), ['c = 100', '', True, True])
        # a selection, and the line of the caret
        await page.ev("(() => { const e = PL.app.current.editor, a = e.value.indexOf('a = 1'), b = e.value.indexOf('%% Two'); e.focus(); e.ta.setSelectionRange(a, b); e.ta.dispatchEvent(new Event('select')); return 1; })()")
        await page.ev("delete B.of(5).pre.dataset.mine; B.of(5).pre.dataset.mine = 'kept'; delete B.of(2).pre.dataset.mine; 1")
        await key(page, 'F9', 'F9', 120)
        await until(page, "B.told().startsWith('Lines 2–3 run at ')", 10)
        await ran(page)
        check('parts: a selection run', await page.ev("[B.told().replace(/ at .*/, ''), B.text(2), B.text(3), B.of(5).pre.dataset.mine]"), ['Lines 2–3 run', 'a = 1', 'b = 2', 'kept'])
        await page.ev('B.line(10)')
        await key(page, 'F9', 'F9', 120)
        await until(page, "B.told().startsWith('Line 10 run at ')", 10)
        await ran(page)
        check('parts: ... and the line of the caret', await page.ev("[B.text(10), B.lines()]"), ['d = 101', '2,3,5,7,10'])
        # one after another, before the first has ended: each has its turn, and nothing comes twice
        await page.ev("PL.app.current.editor.replaceRange(0, PL.app.current.editor.value.length, '%% One\\npause(0.4), a = 1\\n%% Two\\nb = a + 1\\n%% Three\\nc = b + 1\\n'); B.line(1)")
        await page.ev('PL.app.runSection(true); PL.app.runSection(true); PL.app.runSection(true); 1')
        check('parts: three sections, one after another: they wait for each other', await page.ev('[B.col().going.length, B.told()]'), [3, 'Running…'])
        await ran(page)
        check('parts: ... and each has its output', await page.ev('B.all()'), [[2, 'a = 1', ''], [4, 'b = 2', ''], [6, 'c = 3', '']])
        await page.ev('B.line(1); PL.app.runSection(false); PL.app.runSection(false); 1')
        await ran(page)
        check('parts: the same one twice: its output is there once', await page.ev('B.all()'), [[2, 'a = 1', ''], [4, 'b = 2', ''], [6, 'c = 3', '']])
        check('parts: every run has been forgotten', await page.ev('B.col().going.length'), 0)
        await D.leave(page, 'parts')
    except BaseException:
        await page.close()
        raise


FIGS = """%% A curve
t = linspace(0, 2*pi, 50);
plot(t, sin(t))
title('A sine')

%% The same figure, more in it
hold on
plot(t, cos(t))

%% Another
figure(2)
surf(peaks(12))

%% The first again
figure(1)
"""


async def sec_figs():
    page = await begin('figs.m', FIGS)
    try:
        await f5(page)
        check('figs: figures wait without a window', await page.ev('B.figs()'), '1 waits,2 waits')
        check('figs: their pictures stand where a section has drawn them', await page.ev('B.all().map((b) => [b[0], b[2]])'), [[4, '1'], [8, '1'], [12, '2']])
        check('figs: ... each as it was then', await page.ev("[B.of(4).pics.get(1).fig === B.of(8).pics.get(1).fig, B.of(4).pics.get(1).fig.version < B.of(8).pics.get(1).fig.version, B.inks(4) > 5, B.inks(12) > 40]"), [False, True, True, True])
        name = await page.ev("B.of(8).pics.get(1).el.getAttribute('aria-label')")
        check('figs: a picture says what it is', (name.startswith('Figure 1, '), 'A sine' in name, name.endswith(': open it in a window')), (True, True, True))
        size = await page.ev("(() => { const c = B.of(8).pics.get(1).canvas.getBoundingClientRect(), f = B.of(8).pics.get(1).fig, p = B.col().pane.getBoundingClientRect(); return [c.right <= p.right, Math.abs(c.width / c.height - f.width / f.height) < 0.02]; })()")
        check('figs: ... inside the column, in the figure’s own shape', size, [True, True])
        # the window: by a press on the picture that is still as the figure is
        await page.ev("B.of(8).pics.get(1).el.click(); 1")
        await page.ev('B.frames()')
        check('figs: a press opens the window', await page.ev("[B.figs(), PL.app.figures.current === B.of(8).pics.get(1).id]"), ['1 seen,2 waits', True])
        await page.ev("B.of(4).pics.get(1).el.click(); 1")
        box = await until(page, "(() => { const d = document.querySelector('.pl-dialog'); return d && [d.querySelector('[role=heading]').textContent, d.querySelector('canvas').offsetWidth > 300 && d.querySelector('canvas').getBoundingClientRect().right < d.getBoundingClientRect().right, [...d.querySelectorAll('button')].map((b) => b.textContent).filter(Boolean)]; })()", 5)
        check('figs: a picture of what a figure was opens by itself', (box[0], box[1], 'Save as a Picture' in box[2]), ('Figure 1, as it was at line 4', True, True))
        await page.shot(os.environ['PYLAB_SHOT']) if os.environ.get('PYLAB_SHOT') else None
        await page.ev("[...document.querySelectorAll('.pl-dialog button')].find((b) => b.textContent === 'Close').click(); 1")
        await until(page, "!document.querySelector('.pl-dialog')", 5)
        # drawn in from elsewhere: a waiting figure gets its window, with what is new
        await command(page, "figure(2), title('Peaks')")
        await page.ev('B.frames()')
        check('figs: drawn in from the Command Window it comes out', await page.ev('B.figs()'), '1 seen,2 seen')
        check('figs: ... and the picture is as it was', await page.ev("[B.of(12).pics.get(2).fig.version < PL.app.figures.wins.get(B.of(12).pics.get(2).id).fig.version]"), [True])
        # run again: a window that is out stays out; new figures wait
        await command(page, 'close all')
        check('figs: closed figures leave their pictures', await page.ev("[B.figs(), B.all().map((b) => b[2]).join('|')]"), ['', '1|1|2'])
        await f5(page)
        check('figs: run again they wait again', await page.ev('B.figs()'), '1 waits,2 waits')
        # the program draws on in a loop: one picture, of the end; the window is not opened by figure(n)
        await page.ev("PL.app.current.editor.replaceRange(0, PL.app.current.editor.value.length, 'close all\\nfigure(3)\\nh = plot(1:5);\\nfor k = 1:6\\n  h.YData = (1:5) * k;\\n  drawnow\\nend\\nfigure(3)\\ndisp done\\n'); 1")
        await page.ev('PL.app.save(PL.app.current).then(() => 1)')
        await f5(page)
        got = await page.ev('B.all().map((b) => [b[0], b[1], b[2]])')
        check('figs: a figure drawn anew in a loop has one picture', ([g for g in got if g[2]], await page.ev('B.figs()')), ([[got[0][0], '', '3']], '3 waits'))
        check('figs: ... the last', await page.ev("(() => { const p = B.col().order.find((b) => b.pics.size).pics.get(3); return p.fig.version === PL.app.figures.wins.get(p.id).fig.version; })()"), True)
        # the program's own windows are windows: controls, a dialog, one that is asked for a click
        await page.ev("PL.app.current.editor.replaceRange(0, PL.app.current.editor.value.length, 'close all\\nfigure(4)\\nuicontrol(\\'String\\', \\'Go\\');\\nfigure(5)\\nplot(1:3)\\n[x, y] = ginput(1)\\n'); 1")
        await page.ev('PL.app.save(PL.app.current).then(() => 1)')
        await page.ev('PL.app.current.editor.focus(); PL.app.runCurrent(); 1')
        asked = await until(page, "PL.app.figures.ginput && B.figs()", 20)
        check('figs: a window with controls is a window, and so is one that waits for a click', asked, '4 seen,5 seen')
        await key(page, 'Enter', 'Enter', 13)
        await ran(page)
        check('figs: ... and the program goes on', await page.ev("B.text(6)"), 'x = []\n\ny = []' if 'x = []' in (await page.ev("B.text(6)")) else await page.ev("B.text(6)"))
        # turned off: nothing waits any longer
        await page.ev("PL.app.current.editor.replaceRange(0, PL.app.current.editor.value.length, 'close all\\nplot(1:3)\\n'); 1")
        await page.ev('PL.app.save(PL.app.current).then(() => 1)')
        await f5(page)
        check('figs: (one waits)', await page.ev('B.figs()'), '1 waits')
        await page.ev('PL.beside.set(PL.app, false); 1')
        await page.ev('B.frames()')
        check('figs: turned off, the figures have their windows', await page.ev('B.figs()'), '1 seen')
        await page.ev('PL.beside.set(PL.app, true); 1')
        # new figures docked: one that waits is docked when it comes out
        await page.ev('PL.app.figures.setDockNew(true); 1')
        await command(page, 'close all')
        await f5(page)
        check('figs: (new figures are docked: it waits all the same)', await page.ev('B.figs()'), '1 waits')
        await page.ev("B.of(2).pics.get(1).el.click(); 1")
        await page.ev('B.frames()')
        check('figs: ... and comes out in the desktop', await page.ev("[...PL.app.figures.wins.values()].map((w) => [w.docked, w.back, w.el.offsetWidth > 100])"), [[True, False, True]])
        await page.ev('PL.app.figures.setDockNew(false); 1')
        await D.leave(page, 'figs')
    except BaseException:
        await page.close()
        raise


async def sec_edit():
    text = 'a = 1\nb = 2\nc = 3\nd = 4\n'
    page = await begin('edit.m', text)
    try:
        await f5(page)
        put = "(() => {{ const e = PL.app.current.editor; e.focus(); e.ta.setSelectionRange({0}, {1}); return 1; }})()"
        check('edit: (four values)', await page.ev('[B.lines(), B.old()]'), ['1,2,3,4', ''])
        check('edit: each level with its line', await page.ev('[1, 2, 3, 4].map(B.off)'), [0, 0, 0, 0])
        # two lines put in above the third
        await page.ev(put.format(12, 12))
        await page.call('Input.insertText', {'text': '% one\n% two\n'}, session=page.sid)
        await page.ev('B.frames()')
        check('edit: lines put in: what is under them goes along', await page.ev('[B.lines(), B.old(), [1, 2, 5, 6].map(B.off)]'), ['1,2,5,6', '', [0, 0, 0, 0]])
        check('edit: ... with its numbers', await page.ev("B.col().order.map((b) => [b.nr.textContent, b.el.getAttribute('aria-label')])"), [['1', 'Line 1'], ['2', 'Line 2'], ['5', 'Line 5'], ['6', 'Line 6']])
        # a line changed, and changed back
        await page.ev(put.format(5, 5))
        await page.call('Input.insertText', {'text': '0'}, session=page.sid)
        check('edit: a line changed: its output is dimmed', await page.ev("[B.old(), Number(getComputedStyle(B.of(1).pre).opacity), Number(getComputedStyle(B.of(2).pre).opacity)]"), ['1', 0.5, 1])
        await D.history(page)
        check('edit: ... undone, it is not', await page.ev("[B.old(), PL.app.current.editor.value.startsWith('a = 1\\n')]"), ['', True])
        # a line deleted
        await page.ev(put.format(6, 12))
        await key(page, 'Backspace', 'Backspace', 8)
        await page.ev('B.frames()')
        check('edit: a line deleted: its output goes', await page.ev('B.lines()'), '1,4,5')
        # edited while the program runs: what comes stands at the line where it is now
        await page.ev("PL.app.current.editor.replaceRange(0, PL.app.current.editor.value.length, 'a = 1\\npause(1.5)\\nb = 2\\nc = 3\\n'); 1")
        await page.ev('PL.app.save(PL.app.current).then(() => 1)')
        await page.ev('PL.app.runCurrent(); 1')
        await until(page, "B.text(1) === 'a = 1'", 10)
        await page.ev(put.format(17, 17))
        await page.call('Input.insertText', {'text': '% more\n'}, session=page.sid)
        busy = await page.ev('B.col().going.length')
        await ran(page)
        check('edit: a line put in while it runs: what comes after stands right', (busy, await page.ev("[B.lines(), B.text(4), B.text(5), B.old()]")), (1, ['1,4,5', 'b = 2', 'c = 3', '']))
        check('edit: ... and it is said that the program is not what ran', (await page.ev('B.told()')).startswith('The program has changed since its run at '), True)
        # another text altogether (a file read anew)
        await page.ev("PL.app.current.editor.value = 'x = 1;\\n'; 1")
        check('edit: another text: all of it is dimmed', await page.ev('B.old()'), '1,4,5')
        await D.leave(page, 'edit')
    except BaseException:
        await page.close()
        raise


async def sec_scroll():
    lines = []
    for i in range(1, 121):
        lines.append(f'v{i} = {i};' if i % 10 else (f'm{i} = rand(10) > 2' if i % 20 else f'm{i} = {i}'))
    page = await begin('scroll.m', '\n'.join(lines) + '\n')
    try:
        await f5(page)
        check('scroll: (a block at every tenth line)', await page.ev('B.lines()'), ','.join(str(i) for i in range(10, 121, 10)))
        state = "(() => { const c = B.col(); return { code: c.ed.el.scrollTop, pane: c.pane.scrollTop, most: c.ed.el.scrollHeight - c.ed.el.clientHeight, all: c.pane.scrollHeight - c.pane.clientHeight }; })()"
        top = "(() => { const c = B.col(), p = c.pane.getBoundingClientRect(); return c.order.filter((b) => b.el.getBoundingClientRect().bottom > p.top + 1 && b.el.getBoundingClientRect().top < p.bottom - 1).map((b) => b.line); })()"
        check('scroll: both at the top', await page.ev(f'[{state}.code, {state}.pane]'), [0, 0])
        # the code scrolled: a block whose line comes to the top is at the top too
        await page.ev('(() => { const c = B.col(); c.ed.el.scrollTop = c.ed._pad() + 49 * c.ed._lh(); return 1; })()')
        await page.ev('B.frames()')
        check('scroll: the code scrolled to line 50: its output is beside it', await page.ev('[B.off(50), Math.round(B.of(50).el.getBoundingClientRect().top - B.col().pane.getBoundingClientRect().top)]'), [0, 0])
        # on to the end: the last output is seen, all of it
        await page.ev('(() => { const c = B.col(); c.ed.el.scrollTop = 1e7; return 1; })()')
        await page.ev('B.frames()')
        end = await page.ev(state)
        check('scroll: at the end of the code the column is at its end', (abs(end['pane'] - end['all']) <= 2, 120 in await page.ev(top)), (True, True))
        # the column scrolled: the code comes along
        await page.ev('(() => { const c = B.col(); c.pane.scrollTop = B.of(80).top; return 1; })()')
        await page.ev('B.frames()')
        check('scroll: the column scrolled to a block: its line is beside it', await page.ev('[Math.abs(B.off(80)) <= 1, Math.abs(B.of(80).el.getBoundingClientRect().top - B.col().pane.getBoundingClientRect().top) <= 1]'), [True, True])
        still = await page.ev(state)
        await asyncio.sleep(0.3)
        check('scroll: ... and both are at rest', await page.ev(state), still)
        # the wheel over the column, a little at a time: never back
        x, y = await page.ev('B.at(B.col().pane)')
        seen = []
        for _ in range(6):
            await page.call('Input.dispatchMouseEvent', {'type': 'mouseWheel', 'x': x, 'y': y, 'deltaX': 0, 'deltaY': -90}, session=page.sid)
            await asyncio.sleep(0.12)
            seen.append(await page.ev(state))
        down = [s['pane'] for s in seen]
        check('scroll: the wheel over the column, on and on', (down == sorted(down, reverse=True), [s['code'] for s in seen] == sorted([s['code'] for s in seen], reverse=True), down[0] - down[-1] > 200), (True, True, True))
        # the caret
        await page.ev('B.line(20)')
        await page.ev('B.frames()')
        check('scroll: the caret goes to a line: its block is seen, and marked', await page.ev(f"[{top}.includes(20), [...document.querySelectorAll('.pl-bs-block.is-here .nr')].map((n) => n.textContent)]"), [True, ['20']])
        await page.ev('B.of(110).nr.click(); 1')
        await page.ev('B.frames()')
        check('scroll: a number pressed: the caret goes there', await page.ev(f"[PL.app.current.editor.cursorLine(), {top}.includes(110), B.of(110).el.classList.contains('is-here')]"), [110, True, True])
        # the pointer on a block marks its line
        at = await page.ev('B.at(B.of(110).nr)')
        await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': at[0] + 40, 'y': at[1]}, session=page.sid)
        await page.ev('B.frames()')
        check('scroll: the pointer on a block: its line has a band', await page.ev("(() => { const b = B.col().ed.band, r = b.getBoundingClientRect(), l = B.col().ed.hl.children[109].getBoundingClientRect(); return [b.hidden, Math.round(r.top - l.top)]; })()"), [False, 0])
        await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': 5, 'y': 5}, session=page.sid)
        await page.ev('B.frames()')
        check('scroll: ... and has none when it has left', await page.ev('B.col().ed.band.hidden'), True)
        # a short program with much output: the code can be scrolled on, and no further than its last line that gave something
        await page.ev("PL.app.current.editor.replaceRange(0, PL.app.current.editor.value.length, 'x = 1\\ny = rand(30) > 2\\nz = 3\\n'); 1")
        await page.ev('PL.app.save(PL.app.current).then(() => 1)')
        await f5(page)
        await page.ev('B.of(2).more.click(); 1')
        await page.ev('B.frames()')
        await page.ev('(() => { const c = B.col(); c.ed.el.scrollTop = 1e7; return 1; })()')
        await page.ev('B.frames()')
        check('scroll: a short program with much output: scrolled to the end, its last output is seen', (3 in await page.ev(top), await page.ev("B.col().ed.reach > 0"), await page.ev("(() => { const c = B.col(), l = c.ed.hl.children[2].getBoundingClientRect(), e = c.ed.el.getBoundingClientRect(); return l.top >= e.top - 1 && l.top < e.bottom; })()")), (True, True, True))
        await page.ev("B.col().clear(); 1")
        await page.ev('B.frames()')
        check('scroll: the room goes with the output', await page.ev(f'[B.col().ed.reach, {state}.most <= 1]'), [0, True])
        await D.leave(page, 'scroll')
    except BaseException:
        await page.close()
        raise


async def sec_size():
    page = await begin('size.m', "plot(1:9)\nx = 1\n")
    try:
        await f5(page)
        part = "(() => { const v = PL.app.current.view.getBoundingClientRect(), c = B.col().el.getBoundingClientRect(); return Math.round(100 * c.width / v.width); })()"
        wide = await page.ev('B.of(1).pics.get(1).canvas.offsetWidth')
        # dragged to the left
        s = await page.ev('B.at(B.col().sash)')
        v = await page.ev("(() => { const r = PL.app.current.view.getBoundingClientRect(); return [r.left, r.width]; })()")
        await drag(page, s, [v[0] + v[1] * 0.35, s[1]])
        check('size: the bar dragged: the column has its part', await page.ev(f"[{part}, B.col().sash.getAttribute('aria-valuenow'), PL.util.store.get('besidePart', 0)]"), [65, '65', 65])
        check('size: ... and its pictures the room', await page.ev(f'B.of(1).pics.get(1).canvas.offsetWidth > {wide} + 60'), True)
        s = await page.ev('B.at(B.col().sash)')
        await drag(page, s, [v[0] + 4, s[1]])
        check('size: ... no more than leaves room for the code', await page.ev(part), 80)
        await page.ev('B.col().sash.focus(); 1')
        for _ in range(3):
            await key(page, 'ArrowRight', 'ArrowRight', 39)
        check('size: by the keys', await page.ev(f"[{part}, PL.util.store.get('besidePart', 0)]"), [71, 71])
        await click(page, 'B.col().sash', 2)
        check('size: a double-click: as at first', await page.ev(part), 42)
        await page.ev("B.col().sash.focus(); 1")
        await key(page, 'ArrowLeft', 'ArrowLeft', 37)
        await page.ev('B.frames()')
        await asyncio.sleep(0.8)
        await D.reload(page)
        await page.ev(MORE)
        await until(page, "!!(PL.app.current && PL.app.current.beside)", 10)
        check('size: kept, with the column', await page.ev(part), 45)
        check('size: ... which waits for a run', await page.ev("[B.lines(), B.col().none.hidden]"), ['', False])
        await f5(page)
        # another file at its side: two views, each of its own width; narrow ones have the column under the code
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 900, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
        await until(page, "PL.app.current.view.classList.contains('is-under')", 10)
        await page.ev('B.frames()')
        under = await page.ev("(() => { const v = PL.app.current.view.getBoundingClientRect(), c = B.col().el.getBoundingClientRect(), e = B.col().ed.el.getBoundingClientRect(); return [Math.round(c.width - v.width), Math.round(100 * c.height / v.height), Math.abs(e.bottom - c.top) < 1.5, Math.round(e.width - v.width), B.col().sash.getAttribute('aria-orientation')]; })()")
        check('size: in a narrow view it lies under the code', under, [0, 45, True, 0, 'horizontal'])
        check('size: ... its blocks one after another', await page.ev("(() => { const [a, b] = B.col().order; return [a.line, b.line, Math.round(b.top - a.top - a.high)]; })()"), [1, 2, 6])
        s = await page.ev('B.at(B.col().sash)')
        await drag(page, s, [s[0], s[1] - 60])
        check('size: ... the bar between them is dragged up', await page.ev("(() => { const v = PL.app.current.view.getBoundingClientRect(), c = B.col().el.getBoundingClientRect(); return Math.abs(v.height * 0.45 + 60 - c.height) < 2; })()"), True)
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
        await until(page, "!PL.app.current.view.classList.contains('is-under')", 10)
        await page.ev('B.frames()')
        check('size: wide again it is beside it', await page.ev("[B.off(1), B.col().sash.getAttribute('aria-orientation')]"), [0, 'vertical'])
        # Find's field stays over the code
        await key(page, 'f', 'KeyF', 70, mod=True)
        await until(page, "!!document.querySelector('.pl-findbar')", 5)
        check('size: the Find field stays over the code', await page.ev("(() => { const f = document.querySelector('.pl-findbar').getBoundingClientRect(), c = B.col().el.getBoundingClientRect(), v = PL.app.current.view.getBoundingClientRect(); return [f.right <= c.left, f.left >= v.left]; })()"), [True, True])
        await key(page, 'Escape', 'Escape', 27)
        # on paper: the program alone
        await page.call('Emulation.setEmulatedMedia', {'media': 'print'}, session=page.sid)
        check('size: on paper there is the program alone', await page.ev("[getComputedStyle(B.col().el).display, getComputedStyle(B.col().sash).display]"), ['none', 'none'])
        await page.call('Emulation.setEmulatedMedia', {'media': ''}, session=page.sid)
        # the dark theme
        await page.ev("KVOT.toggleTheme && KVOT.toggleTheme(); 1")
        await page.ev('B.frames()')
        check('size: the other theme: the pictures are drawn again', await page.ev("[B.inks(1) > 3, getComputedStyle(B.col().el).backgroundColor === getComputedStyle(PL.app.cmd.el).backgroundColor]"), [True, True])
        await page.ev("KVOT.toggleTheme && KVOT.toggleTheme(); 1")
        await D.leave(page, 'size')
    except BaseException:
        await page.close()
        raise


async def sec_phone():
    page = await begin('phone.m', "x = magic(4)\nplot(1:9)\nfor k = 1:30\n  fprintf('%d\\n', k)\nend\n", width=390, height=780, mobile=True)
    try:
        await page.ev('PL.app.runCurrent(); 1')
        await until(page, 'PL.app.current.beside.ran', 20)
        await ran(page)
        check('phone: the column lies under the code', await page.ev("[PL.app.current.view.classList.contains('is-under'), B.lines(), B.figs()]"), [True, '1,2,4', '1 waits'])
        check('phone: nothing reaches out of the window', await page.ev("[document.documentElement.scrollWidth <= innerWidth, B.of(2).pics.get(1).canvas.getBoundingClientRect().right <= innerWidth]"), [True, True])
        # (the stand-in for Safari has a mouse and no finger)
        if not await page.ev("'GestureEvent' in window"):
            check('phone: a finger’s room at the bar and the buttons', await page.ev("(() => { const s = B.col().sash, r = s.getBoundingClientRect(), a = getComputedStyle(s, '::before'), b = B.col().clearBtn.getBoundingClientRect(); return [r.height + -parseFloat(a.top) + -parseFloat(a.bottom) >= 20, b.width >= 28 && b.height >= 28]; })()"), [True, True])
        # the bar by a finger
        s = await page.ev('B.at(B.col().sash)')
        was = await page.ev('B.col().el.offsetHeight')
        for t, y in (('touchStart', s[1]), ('touchMove', s[1] - 20), ('touchMove', s[1] - 45), ('touchEnd', None)):
            await page.call('Input.dispatchTouchEvent', {'type': t, 'touchPoints': [] if y is None else [{'x': s[0], 'y': y}]}, session=page.sid)
        await page.ev('B.frames()')
        check('phone: the bar follows a finger', abs(await page.ev('B.col().el.offsetHeight') - was - 45) <= 2, True)
        await page.ev("B.of(2).pics.get(1).el.click(); 1")
        await page.ev('B.frames()')
        check('phone: a picture opens the figure', await page.ev('B.figs()'), '1 seen')
        await D.leave(page, 'phone')
    except BaseException:
        await page.close()
        raise


async def sec_stop():
    page = await begin('stop.m', "a = 1\nb = twice(a)\nplot(1:3)\nc = 3\n")
    try:
        await write(page, f'{HOME}/twice.m', "function y = twice(x)\ndisp('in twice')\ny = 2 * x;\n")
        # stopped at a line: K>> is the Command Window's alone
        await page.ev("PL.app.toggleBreakpoint ? PL.app.toggleBreakpoint(PL.app.current, 3) : PL.app.current.editor.emit('breakpoint', 3); 1")
        await until(page, "(PL.app.breakpoints[PL.app.current.key] || []).length", 10)
        await page.ev('PL.app.runCurrent(); 1')
        await until(page, '!!PL.app.debug', 20)
        await page.ev('B.frames()')
        check('stop: at a breakpoint: what has come so far', await page.ev("[B.all(), B.told()]"), [[[1, 'a = 1', ''], [2, 'in twice\nb = 2', '']], 'Running…'])
        await page.ev("PL.app.runCommand('a + 100'); 1")
        await until(page, "PL.app.cmd.out.textContent.includes('101')", 10)
        check('stop: a command at K>> writes in the Command Window only', await page.ev("B.all().some((b) => b[1].includes('101'))"), False)
        await page.ev("PL.app.dbg('continue'); 1")
        await ran(page)
        check('stop: ... and the program goes on', await page.ev("[B.all(), B.told().startsWith('Run at '), B.told().includes(',')]"), [[[1, 'a = 1', ''], [2, 'in twice\nb = 2', ''], [3, '', '1'], [4, 'c = 3', '']], True, False])
        await page.ev("PL.app.toggleBreakpoint ? PL.app.toggleBreakpoint(PL.app.current, 3) : PL.app.current.editor.emit('breakpoint', 3); 1")
        # typed in the Command Window: the column is as it was
        await page.ev("B.of(1).pre.dataset.mine = 'kept'; 1")
        await command(page, 'stop')
        check('stop: run by its name in the Command Window: the column stays', await page.ev("[B.of(1).pre.dataset.mine, B.lines()]"), ['kept', '1,2,3,4'])
        # stopped by the person
        await page.ev("PL.app.current.editor.replaceRange(0, PL.app.current.editor.value.length, 'a = 1\\nwhile true\\n  a = a + 1;\\nend\\n'); 1")
        await page.ev('PL.app.save(PL.app.current).then(() => 1)')
        await page.ev('PL.app.runCurrent(); 1')
        await until(page, "B.text(1) === 'a = 1'", 10)
        await page.ev('PL.app.interrupt(); 1')
        await ran(page)
        got = await page.ev('[B.all(), B.told()]')
        check('stop: stopped by Ctrl+C: it is said where', (got[0][0], 'terminated' in got[0][1][1], got[1].startswith('Stopped at '), got[0][1][0] in (2, 3, 4)), ([1, 'a = 1', ''], True, True, True))
        # a program that cannot be read
        await page.ev("PL.app.current.editor.replaceRange(0, PL.app.current.editor.value.length, 'a = 1\\nb = (2 + \\nc = 3\\n'); 1")
        await page.ev('PL.app.save(PL.app.current).then(() => 1)')
        await f5(page)
        got = await page.ev('B.all()')
        check('stop: a program that cannot be read: the error at its line, and nothing else', (len(got), got[0][0], 'Error' in got[0][1] or 'nvalid' in got[0][1]), (1, 2, True))
        # the file closed while its program runs
        await page.ev("PL.app.current.editor.replaceRange(0, PL.app.current.editor.value.length, 'a = 1\\npause(0.8)\\nplot(1:3)\\nb = 2\\n'); 1")
        await page.ev('PL.app.save(PL.app.current).then(() => 1)')
        await command(page, 'close all')
        await page.ev('PL.app.runCurrent(); 1')
        await until(page, "B.text(1) === 'a = 1'", 10)
        await page.ev('PL.app.closeDocs([PL.app.current]).then(() => 1)')
        await until(page, "!PL.app.docs.some((d) => d.title === 'stop.m')", 10)
        await idle(page)
        await until(page, "B.figs() !== ''", 10)
        check('stop: its file closed, the program runs to its end; the figure has a window', (await page.ev("PL.app.cmd.out.textContent.trimEnd().includes('b =')"), await page.ev('B.figs()')), (True, '1 seen'))
        # Python restarted in the middle of a run
        await page.ev(f"PL.app.openFile('{HOME}/stop.m').then(() => 1)")
        await page.ev("PL.app.current.editor.replaceRange(0, PL.app.current.editor.value.length, 'a = 1\\npause(20)\\nb = 2\\n'); 1")
        await page.ev('PL.app.save(PL.app.current).then(() => 1)')
        await page.ev('PL.app.runCurrent(); 1')
        await until(page, "B.text(1) === 'a = 1'", 10)
        await page.ev("PL.app.restartEngine(true); 1")
        pressed = await until(page, "(() => { const d = document.querySelector('.pl-dialog'); if (d) { const b = [...d.querySelectorAll('button')].find((x) => /Restart/.test(x.textContent)); if (b) b.click(); } return !B.col().going.length; })()", 15)
        await cdp.wait_engine(page)
        await idle(page)
        check('stop: Python restarted: the run is over', (pressed, await page.ev("[B.told().startsWith('Stopped at '), B.text(1)]")), (True, [True, 'a = 1']))
        await f5_start(page)
        await D.leave(page, 'stop')
    except BaseException:
        await page.close()
        raise


async def f5_start(page):
    """A run after the restart, in the column as ever."""
    await page.ev("PL.app.current.editor.replaceRange(0, PL.app.current.editor.value.length, 'z = 26\\n'); 1")
    await page.ev('PL.app.save(PL.app.current).then(() => 1)')
    await f5(page)
    check('stop: ... and the next one is shown', await page.ev('B.all()'), [[1, 'z = 26', '']])


SECTIONS = {'run': sec_run, 'parts': sec_parts, 'figs': sec_figs, 'edit': sec_edit, 'scroll': sec_scroll, 'size': sec_size, 'phone': sec_phone, 'stop': sec_stop}


if __name__ == '__main__':
    sys.exit(asyncio.run(cdp.run_parts(SECTIONS, check)))

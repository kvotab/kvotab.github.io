#!/usr/bin/env python3
"""pylab.html in a real browser: errors, and what the page makes of them.

- explain: Explain under an error in the Command Window: the box it opens,
  with the keyboard too, its Help links, a fault of PyLAB's own with what a
  report of it needs; an error in a callback; a narrow window.
- line: the line where a program stopped, marked in the Editor: it goes with
  its line, and goes away when the line is changed or a command is run.
- room: arrays too large for a page, functions that call themselves without
  end: told in words, and Python goes on.

Start a server on the repository root and headless Chrome as README.md
says, on PYLAB_HTTP_PORT and PYLAB_CDP_PORT (defaults 8811 and 9311), then

    python3 pylab/tests/test-ui-errors.py                 # every section
    python3 pylab/tests/test-ui-errors.py line            # the ones named
    python3 pylab/tests/test-ui-errors.py --jobs 3        # three at a time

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

LOOP = '% a loop that goes a step too far\nx = [3 1 4 1 5];\nd = zeros(1, 5);\nfor k = 1:numel(x)\n  d(k) = x(k+1) - x(k);\nend\ndisp(d)\n'
MORE = r"""(() => {
  window.X = {
    links: () => [...document.querySelectorAll('.pl-cmd-out .o-explain a')],
    box: () => [...document.querySelectorAll('.pl-explain')].pop(),
    parts: () => { const b = X.box(); return b && { what: b.querySelector('p').textContent, found: [...b.querySelectorAll('.found')].map((p) => p.textContent).join(), vars: [...b.querySelectorAll('tbody tr')].map((r) => [...r.cells].map((c) => c.textContent).join('|')),
      heads: [...b.querySelectorAll('h4')].map((h) => h.textContent), see: [...b.querySelectorAll('.see a')].map((a) => a.textContent) }; },
    ed: (name) => PL.app.docs.find((d) => d.title === name).editor,
    // the line marked: [the number in the margin, the message after the line]
    fault: (name) => { const e = X.ed(name); const n = e.gutter.querySelector('.is-fault'), m = e.marksEl.querySelector('.ple-fault'); return n || m ? [n && Number(n.textContent), m && m.textContent] : null; },
  };
  return 1;
})()"""


async def start():
    page = await fresh()
    await page.ev(MORE)
    return page


async def sec_explain():
    page = await start()
    try:
        await write(page, f'{HOME}/step.m', LOOP)
        out = await command(page, 'step')
        check('explain: under the error, its lines and then Explain', out.strip().split('\n')[-5:], ['Index exceeds the number of array elements. Index must not exceed 5.', '', 'Error in step (line 5)', 'd(k) = x(k+1) - x(k);', 'Explain'])
        await page.ev('X.links()[0].click()')
        check('explain: the box', await until(page, 'X.parts()', 5), {
            'what': 'An element was asked for that is not there: the array has 5 in all.', 'found': 'k+1 is 6, and x has 5 elements.', 'vars': ['d|1×5|double|[-2,3,-3,4,0]', 'k|1×1|double|5', 'x|1×5|double|[3,1,4,1,5]'],
            'heads': ['What usually brings it about', 'What to do'], 'see': ['numel', 'size', 'end']})
        check('explain: it has the focus, and its beginning is in view', await page.ev("(() => { const b = X.box(), r = b.getBoundingClientRect(), v = PL.app.cmd.el.getBoundingClientRect(); return [document.activeElement === b, r.top >= v.top - 1, r.top < v.bottom - 40, X.links()[0].getAttribute('aria-expanded')]; })()"), [True, True, True, 'true'])
        await vkey(page, 'Escape', vk=27)
        check('explain: Escape shuts it, back at the link', await page.ev("[!!X.box(), document.activeElement === X.links()[0], X.links()[0].getAttribute('aria-expanded')]"), [False, True, 'false'])
        await vkey(page, 'Enter', vk=13, text='\r')
        check('explain: Enter on the link opens it again', await until(page, '!!X.box()', 5), True)
        await page.ev('X.links()[0].click()')
        check('explain: a second press shuts it', await page.ev('!!X.box()'), False)
        # changed since: the values are those of then
        await command(page, 'x = 1:100;')
        await page.ev('X.links()[0].click()')
        check('explain: the variables as they were then', (await until(page, 'X.parts()', 5) or {}).get('vars', [''])[-1], 'x|1×5|double|[3,1,4,1,5]')
        await page.ev("X.box().querySelector('.see a').click()")
        check('explain: a Help link opens its page', await until(page, "PL.app.docs.some((d) => d.kind === 'help') && document.querySelector('.pl-help').textContent.includes('numel')", 8), True)
        # one's own words need none
        n = await page.ev('X.links().length')
        await command(page, "error('mine:id', 'My own words')")
        check('explain: not under the words of an error given at the prompt', await page.ev('X.links().length'), n)
        # a text that cannot be read
        await command(page, 'if x = 3, end')
        await page.ev('X.links().pop().click()')
        check('explain: a line that cannot be read', await until(page, "X.parts() && X.parts().what.startsWith('A sign stands where none can') && X.box().textContent.includes('To compare, write ==')", 5), True)
        # a fault of PyLAB's own
        await page.ev("PL.engine.run(\"py.exec('from plab import runtime as R; R.B.sinh = lambda *a: {}[1]', py.dict());\").then(() => 1)")
        out = await command(page, 'sinh(1)')
        check('explain: a fault of its own is one line', out.strip().split('\n')[-2:], ['Internal error: KeyError: 1', 'Explain'])
        await page.ev('X.links().pop().click()')
        await until(page, "!!(X.box() && X.box().querySelector('details'))", 5)
        check('explain: ... with the details for a report, shut', await page.ev("(() => { const d = X.box().querySelector('details'), t = d.querySelector('pre').textContent; return [d.open, t.startsWith('PyLAB 2'), t.includes('Python 3.'), t.includes('Line: sinh(1)'), t.includes('KeyError: 1')]; })()"), [False, True, True, True, True])
        await page.ev("PL.engine.run(\"py.exec('from plab import runtime as R; R.B.sinh = R.BUILTINS[\\\"sinh\\\"].fn', py.dict());\").then(() => 1)")
        # in a callback
        await command(page, "f = figure('Visible', 'off'); b = uicontrol('Callback', @(s, e) nosuch(1));")
        await page.ev("PL.engine.run(\"cb = b.Callback; cb(b, []);\").then(() => 1)")
        check('explain: an error in a callback has it too', await until(page, "F.said().trimEnd().endsWith('Explain')", 5), True)
        # narrow
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 780, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
        await asyncio.sleep(0.4)
        check('explain: in a narrow window it is as wide as the Command Window', await page.ev("(() => { const b = X.box().getBoundingClientRect(), c = PL.app.cmd.el; return [b.width <= c.clientWidth, c.scrollWidth <= c.clientWidth + 1, document.documentElement.scrollWidth <= 390]; })()"), [True, True, True])
        await D.leave(page, 'explain')
    except BaseException:
        await page.close()
        raise


async def sec_line():
    page = await start()
    try:
        await write(page, f'{HOME}/step.m', LOOP)
        await page.ev(f"PL.app.openFile('{HOME}/step.m').then(() => 1)")
        await command(page, 'step')
        said = 'Index exceeds the number of array elements. Index must not exceed 5.'
        check('line: marked, with the message after it', await until(page, "X.fault('step.m')", 5), [5, said])
        check('line: the message stands clear of the code', await page.ev("(() => { const e = X.ed('step.m'), m = e.marksEl.querySelector('.ple-fault span').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(e.hl.children[4]); const l = r.getBoundingClientRect(); return [m.left > l.right + 10, Math.abs(m.top - l.top) < 4]; })()"), [True, True])
        check('line: said to a screen reader when the caret comes to it', await page.ev("X.ed('step.m').lineSaid(5)"), f'The program stopped here: {said}')
        await page.ev("X.ed('step.m').replaceRange(0, 0, '% one line more\\n')")
        check('line: a line put in above moves it', await until(page, "(X.fault('step.m') || [])[0] === 6", 5), True)
        await page.ev("(() => { const e = X.ed('step.m'), at = e.value.indexOf('x(k+1)'); e.replaceRange(at, at + 6, 'x(k)'); return 1; })()")
        check('line: the line changed, it is gone', await until(page, "X.fault('step.m') === null", 5), True)
        # not saved: the lines that ran are not those shown
        await command(page, 'step')
        check('line: none in a text that is not the one that ran', await page.ev("X.fault('step.m')"), None)
        await page.ev("PL.app.save(PL.app.docs.find((d) => d.title === 'step.m')).then(() => 1)")
        await command(page, 'step; nosuch')
        check('line: none for an error at the prompt', await page.ev("X.fault('step.m')"), None)
        await write(page, f'{HOME}/two.m', 'function two(n)\nif n > 1\n  inner(n);\nend\nend\nfunction inner(n)\nq = n.field;\nend\n')
        await page.ev(f"PL.app.openFile('{HOME}/two.m').then(() => 1)")
        await command(page, 'two(3)')
        check('line: the innermost of a program’s functions', await until(page, "(X.fault('two.m') || [])[0]", 5), 7)
        await command(page, 'a = 1;')
        check('line: gone with the next command', await page.ev("X.fault('two.m')"), None)
        await D.leave(page, 'line')
    except BaseException:
        await page.close()
        raise


async def sec_room():
    page = await start()
    try:
        out = await command(page, 'zeros(40000);')
        check('room: an array too large, by its size', out.strip().split('\n')[-2], 'Requested 40000x40000 array (11.9 GB) exceeds the 2.0 GB that one array can have here.')
        out = await command(page, 'c = {}; for k = 1:9, c{k} = ones(8000, 9000); end')
        check('room: many large ones, until there is no more', out.strip().split('\n')[-2], 'Out of memory: there is no room for an array of 8000x9000 (549 MB).')
        await command(page, 'clear c')
        out = await command(page, 'x = ones(3); disp(sum(x(:)))')
        check('room: ... and Python goes on', out.strip().split('\n')[-1].strip(), '9')
        await write(page, f'{HOME}/again.m', 'function y = again(n)\ny = 1 + again(n + 1);\nend\n')
        out = await command(page, 'again(1)')
        lines = out.strip().split('\n')
        check('room: a function that calls itself without end', [any(s.startswith('Maximum recursion limit reached') for s in lines), out.count('Error in again (line 2)'), any(s.startswith('(this ') for s in lines)], [True, 1, True])
        out = await command(page, 'g = @(n) g(n - 1); disp(7)')
        check('room: ... and Python goes on after that', out.strip().split('\n')[-1].strip(), '7')
        await D.leave(page, 'room')
    except BaseException:
        await page.close()
        raise


SECTIONS = {'explain': sec_explain, 'line': sec_line, 'room': sec_room}


if __name__ == '__main__':
    sys.exit(asyncio.run(cdp.run_parts(SECTIONS, check)))
